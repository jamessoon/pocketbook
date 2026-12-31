import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.49.8';
import {deliverEmail,emailWithPresentation,ResendRejectedError,type ReportStats} from './report.ts';
import {reportPresentation} from './presentation.ts';
import type {ReportExpense} from './analysis.ts';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization,apikey,x-client-info,content-type','Cache-Control':'no-store'};
const reply=(status:number,data:unknown)=>Response.json(data,{status,headers:cors});
const env=(key:string)=>Deno.env.get(key) || '';
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response(null,{headers:cors});
  if(req.method!=='POST')return reply(405,{error:'POST required'});
  const url=env('SUPABASE_URL');
  const db=createClient(url,env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});
  const lease=crypto.randomUUID();
  let reportId:string|null=null;
  let manualRequest:string|null=null;
  let month:string|null=null;
  try{
    let household:string;
    const secret=req.headers.get('x-hhexpense-job');
    if(secret!==null){
      if(!/^[a-f0-9]{64}$/.test(secret))return reply(401,{error:'Invalid scheduler credential'});
      household=(await req.json()).household_id;
      if(typeof household!=='string')return reply(400,{error:'Household required'});
    }else{
      const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
      if(!token)return reply(401,{error:'Sign in to run a report.'});
      const userDb=createClient(url,env('SUPABASE_ANON_KEY'),{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false}});
      const user=await userDb.auth.getUser(token);
      if(user.error || !user.data.user)return reply(401,{error:'Sign in again.'});
      const member=await userDb.from('members').select('household_id').eq('user_id',user.data.user.id).maybeSingle();
      if(member.error || !member.data)return reply(403,{error:'Join a household before running a report.'});
      household=member.data.household_id;
      const body=await req.json().catch(()=>null);
      if(!/^\d{4}-(0[1-9]|1[0-2])-01$/.test(body?.month || '') ||
         !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body?.request_id || ''))
        return reply(400,{error:'Choose a report month and press Send report.'});
      manualRequest=body.request_id;
      month=body.month;
    }
    const claim=manualRequest ? await db.rpc('prepare_manual_report',{p_household:household,p_month:month,p_request:manualRequest}) : await db.rpc('claim_monthly_report',{p_household:household,p_lease:lease,p_job_secret:secret});
    if(claim.error)return reply(claim.error.code==='42501'?403:500,{error:'Could not claim report. Check the report migration and scheduler credential.'});
    const work=claim.data;
    if(work.status!=='claimed')return reply(200,{status:work.status==='sent'?'already_sent':work.status});
    reportId=work.id;
    const stats:ReportStats=work.stats;
    async function ownedUpdate(fields:Record<string,unknown>){
      const result=await db.from('reports').update(fields).eq('id',work.id).eq('lease',lease).select('id').maybeSingle();
      if(result.error || !result.data)throw new Error('Report lease expired; retry from Reports.');
    }
    const recipients=await db.from('report_recipients').select('email').eq('household_id',household);
    if(recipients.error)throw new Error('Could not read report recipients.');
    // Keep the original request's recipients on retries. A removed address is reported
    // explicitly below instead of silently disappearing from the send result.
    const addresses=manualRequest ? work.recipients as string[] : recipients.data.map(row=>row.email);
    async function finishManual(delivered:boolean){
      const result=await db.rpc('finish_manual_report',{p_request:manualRequest,p_delivered:delivered});
      if(result.error)throw new Error('Could not finish recording the send. Retry the same request.');
    }
    if(!addresses.length){
      if(manualRequest)await finishManual(false);
      return reply(200,{status:'saved'});
    }
    const table=manualRequest?'manual_report_deliveries':'report_deliveries';
    const foreignKey=manualRequest?'request_id':'report_id';
    const deliveryGroup=manualRequest || reportId;
    const from=env('REPORT_FROM_EMAIL'),resend=env('RESEND_API_KEY');
    if(!from || !resend)throw new Error('Report saved. Set RESEND_API_KEY and REPORT_FROM_EMAIL to send it.');
    const owner=manualRequest?'manual_report_requests':'reports';
    const ownerId=manualRequest || reportId;
    const existing=await db.from(owner).select('presentation_base64').eq('id',ownerId).single();
    if(existing.error)throw new Error('Could not read the report presentation. Apply the presentation migration.');
    let presentation=existing.data.presentation_base64 as string|null;
    if(!presentation){
      const stop=new Date(stats.month+'T00:00:00Z');stop.setUTCMonth(stop.getUTCMonth()+1);
      // Keep category names consistent with the report's saved snapshot.
      const names=new Map(stats.categories.map(c=>[c.id,c.name]));
      const expenses:ReportExpense[]=[];
      for(let page=0;page<20;page++){
        const start=page*500;
        const chunk=await db.from('expenses').select('spent_on,description,amount_sgd,is_fixed,trip_id,sgd_confirmed,category_id')
          .eq('household_id',household).gte('spent_on',stats.month).lt('spent_on',stop.toISOString().slice(0,10))
          .order('spent_on').order('id').range(start,start+499);
        if(chunk.error){
          console.error('Report expense query failed',chunk.error);
          throw new Error('Could not read report expenses. Check the Edge Function logs.');
        }
        expenses.push(...chunk.data.map(e=>({...e,amount_sgd:Number(e.amount_sgd),category_name:names.get(e.category_id) || 'Uncategorized'})));
        if(chunk.data.length<500)break;
        if(page===19)throw new Error('Report has too many expenses to attach a presentation.');
      }
      const generated=await reportPresentation(stats,expenses);
      const saved=await db.from(owner).update({presentation_base64:generated}).eq('id',ownerId)
        .is('presentation_base64',null).select('presentation_base64').maybeSingle();
      if(saved.error)throw new Error('Could not save the report presentation.');
      if(saved.data)presentation=saved.data.presentation_base64;
      else{
        const latest=await db.from(owner).select('presentation_base64').eq('id',ownerId).single();
        if(latest.error || !latest.data.presentation_base64)throw new Error('Could not reuse the report presentation.');
        presentation=latest.data.presentation_base64;
      }
    }
    const failures:string[]=[];
    const deliveries:{email:string;status:'accepted'|'already_accepted'|'pending'|'removed';error?:string}[]=[];
    let newlyAccepted=0, previouslyAccepted=0;
    for(const email of addresses){
      if(!manualRequest)await ownedUpdate({lease_until:new Date(Date.now()+600000).toISOString()});
      try {
        // Check the latest subscription and retain exactly the same payload and key across retries.
        const current=await db.from('report_recipients').select('email').eq('household_id',household).eq('email',email).maybeSingle();
        if(current.error)throw new Error('Could not check the email subscription.');
        if(!current.data){deliveries.push({email,status:'removed'});continue;}
        const payload=emailWithPresentation(stats,from,email,presentation);
        const saved=await db.from(table).upsert({[foreignKey]:deliveryGroup,email,payload},
          {onConflict:foreignKey+',email',ignoreDuplicates:true});
        if(saved.error)throw new Error('Could not prepare email delivery.');
        const lookup=await db.from(table).select('id,payload,first_attempt,provider_id').eq(foreignKey,deliveryGroup).eq('email',email).single();
        if(lookup.error)throw new Error('Could not read delivery status.');
        let delivery=lookup.data;
        if(!delivery.provider_id && work.ai_text && delivery.payload.text.endsWith('\n\n'+work.ai_text)){
          throw new Error('A pending email from the earlier report format needs a Resend dashboard check before retrying.');
        }
        if(delivery.provider_id){previouslyAccepted++;deliveries.push({email,status:'already_accepted'});continue;}
        const mark=async(providerId:string)=>{
          const mark=await db.from(table).update({provider_id:providerId}).eq('id',delivery.id);
          if(mark.error)throw new Error('Could not record the accepted delivery. Retry from Reports.');
        };
        try {await deliverEmail(delivery,resend,mark)}
        catch(error){
          // A 403 is an explicit provider rejection, not an ambiguous send.
          // If the sender secret changed, replace only this pending delivery
          // with a new payload and idempotency key. Accepted peers are untouched.
          if(!(error instanceof ResendRejectedError) || error.status!==403 || delivery.payload.from===from)throw error;
          const replacement=emailWithPresentation(stats,from,email,presentation);
          const refreshed=await db.from(table).update({id:crypto.randomUUID(),payload:replacement,first_attempt:new Date().toISOString()})
            .eq('id',delivery.id).is('provider_id',null).select('id,payload,first_attempt,provider_id').maybeSingle();
          if(refreshed.error || !refreshed.data)throw new Error('Could not refresh the rejected email. Check recipient status.');
          delivery=refreshed.data;
          await deliverEmail(delivery,resend,mark);
        }
        newlyAccepted++;
        deliveries.push({email,status:'accepted'});
      }catch(error){
        const message=error instanceof Error?error.message:'Email delivery failed.';
        failures.push(message);
        deliveries.push({email,status:'pending',error:message});
      }
    }
    if(failures.length){
      const result={status:'partial',request_id:manualRequest,deliveries,newlyAccepted};
      return reply(manualRequest?200:502,result);
    }
    if(manualRequest)await finishManual(newlyAccepted+previouslyAccepted>0);
    if(!newlyAccepted && !previouslyAccepted)return reply(200,{status:'saved'});
    if(!manualRequest)await ownedUpdate({sent_at:new Date().toISOString()});
    return reply(200,{status:newlyAccepted?'accepted':'already_sent',newlyAccepted,deliveries});
  }catch(error){
    return reply(502,{error:error instanceof Error?error.message:'Report failed. Check the function logs.'});
  }finally{
    if(reportId && !manualRequest)await db.from('reports').update({lease:null,lease_until:null}).eq('id',reportId).eq('lease',lease);
  }
});
