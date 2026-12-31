import pptxgen from 'pptxgenjs';
import {analyzeReport,type ReportExpense} from './analysis.ts';
import {monthName,type ReportStats} from './report.ts';

const color={ink:'183027',muted:'52665B',mint:'9DDCB5',paper:'F7F8F4',green:'2A9D6F',red:'B54D45',blue:'5A93B6'};
const money=(n:number)=>'S$'+Number(n).toLocaleString('en-SG',{minimumFractionDigits:2,maximumFractionDigits:2});
const nextMonth=(month:string)=>{
  const date=new Date(month+'T00:00:00Z');
  date.setUTCMonth(date.getUTCMonth()+1);
  return date.toISOString().slice(0,10);
};

export async function reportPresentationFromAnalysis(s:ReportStats,a:ReturnType<typeof analyzeReport>){
  const deck=new pptxgen();
  deck.layout='LAYOUT_WIDE';
  deck.author='HHExpense';
  deck.subject='Household spending report for '+monthName(s.month);
  deck.title='HHExpense '+monthName(s.month)+' spending report';
  deck.lang='en-SG';
  const text=(slide:ReturnType<typeof deck.addSlide>,value:string,x:number,y:number,w:number,h:number,size=18,bold=false,shade=color.ink)=>
    slide.addText(value,{x,y,w,h,fontFace:'Aptos',fontSize:size,bold,color:shade,margin:0,breakLine:false,vertAlign:'mid',fit:'shrink'});
  const page=(title:string,subtitle:string,number:number)=>{
    const slide=deck.addSlide();slide.background={color:color.paper};
    text(slide,title,0.72,0.48,11.85,0.7,31,true);
    text(slide,subtitle,0.72,1.25,11.8,0.42,16,false,color.muted);
    text(slide,'HHExpense  ·  '+monthName(s.month),0.72,7.08,7,0.22,10,false,color.muted);
    text(slide,String(number).padStart(2,'0'),12.1,7.08,0.5,0.22,10,false,color.muted);
    return slide;
  };
  const row=(slide:ReturnType<typeof deck.addSlide>,label:string,value:string,y:number,bold=false)=>{
    text(slide,label,0.82,y,8.6,0.4,18,bold);
    text(slide,value,9.3,y,3.1,0.4,18,bold);
  };

  {
    const slide=deck.addSlide();slide.background={color:color.ink};
    text(slide,'HHExpense',0.82,0.58,6,0.4,19,true,color.mint);
    text(slide,monthName(s.month)+'\nHousehold spending',0.82,1.7,11.7,1.8,45,true,'FFFFFF');
    text(slide,money(s.total),0.82,4.02,10,0.9,54,true,color.mint);
    text(slide,a.entryCount+' entries  ·  '+(s.total>s.budget?money(s.total-s.budget)+' over budget':money(s.budget-s.total)+' under budget'),0.82,5.25,11,0.45,20,false,'E4EEE6');
    text(slide,'Household expenses  ·  Singapore dollars',0.82,6.79,9,0.25,13,false,'B9CCBF');
  }
  {
    const slide=page('November in context'.replace('November',monthName(s.month)),'Household spending excludes trips; all amounts are in SGD',2);
    text(slide,money(s.total),0.82,2.02,8.7,0.86,51,true);
    text(slide,'spent against '+money(s.budget)+' budget',0.86,2.96,10.7,0.47,23,false,color.muted);
    const change=s.total-s.previous;
    text(slide,(change>=0?'Up ':'Down ')+money(Math.abs(change))+' from the prior month',0.86,3.9,11.8,0.61,29,true,change>0?color.red:color.green);
    row(slide,'Recurring and fixed',money(s.fixed),5.05);
    row(slide,'Day-to-day',money(s.daily),5.57);
    row(slide,'Trip spending, separate',money(s.trips.reduce((n,t)=>n+Number(t.amount),0)),6.09);
  }
  {
    const slide=page('Where the money went','Largest categories in the household total',3);
    const top=[...s.categories].filter(c=>Number(c.amount)>0).sort((x,y)=>Number(y.amount)-Number(x.amount)).slice(0,6);
    if(!top.length)text(slide,'No category spending this month',0.84,3.1,8.8,0.5,22,false,color.muted);
    // Draw labels as ordinary slide text. Some mobile PowerPoint viewers show
    // chart category indices (1–6) despite the names in the chart workbook.
    const largest=Number(top[0]?.amount) || 1;
    top.forEach((category,i)=>{
      const y=1.89+i*0.75;
      text(slide,category.name,0.84,y,2.25,0.38,16,true);
      slide.addShape(deck.ShapeType.rect,{x:3.17,y:y+0.05,w:5.0,h:0.28,
        line:{color:'E0E8E1',transparency:100},fill:{color:'E0E8E1'}});
      slide.addShape(deck.ShapeType.rect,{x:3.17,y:y+0.05,w:Math.max(0.04,5.0*Number(category.amount)/largest),h:0.28,
        line:{color:color.green,transparency:100},fill:{color:color.green}});
      text(slide,money(Number(category.amount)),8.45,y,1.62,0.38,16,true);
    });
    text(slide,'Food, grocery and snacks',10.3,2.32,2.6,0.7,17,true);
    text(slide,money(a.food),10.3,3.07,2.5,0.56,24,true,color.green);
    text(slide,'Shopping',10.3,4.28,2.5,0.38,17,true);
    text(slide,money(a.shopping),10.3,4.71,2.5,0.56,24,true,color.blue);
  }
  {
    const slide=page('Everyday food and groceries','Description counts show recorded purchases, not meal prices per person',4);
    row(slide,'Food & drink',money(a.foodDrink),1.98,true);
    row(slide,'Groceries',money(a.grocery),2.54,true);
    row(slide,'Snacks',money(a.snack),3.1,true);
    text(slide,'Lunch',0.86,4.23,3.1,0.44,24,true);
    text(slide,money(a.lunch.amount)+' across '+a.lunch.count+' entries',4.17,4.23,7.1,0.44,23,true,color.green);
    text(slide,'Dinner',0.86,4.83,3.1,0.44,24,true);
    text(slide,money(a.dinner.amount)+' across '+a.dinner.count+' entries',4.17,4.83,7.1,0.44,23,true,color.green);
    text(slide,'Day-to-day average: '+money(a.dailyAverage)+' per calendar day',0.86,5.83,11.6,0.42,21,false,color.muted);
  }
  {
    const slide=page('Drinks and shopping','These drink figures use descriptions, so unlabelled drinks are not counted',5);
    row(slide,'Bubble tea',money(a.bubbleTea.amount)+'  ·  '+a.bubbleTea.count+' entries',1.99,true);
    row(slide,'Coffee',money(a.coffee.amount)+'  ·  '+a.coffee.count+' entries',2.58,true);
    row(slide,'Other entries labelled drink',money(a.drinks.amount)+'  ·  '+a.drinks.count+' entries',3.17,true);
    text(slide,'Named drinks combined',0.84,4.12,7.0,0.42,22,true);
    text(slide,money(a.bubbleTea.amount+a.coffee.amount+a.drinks.amount),8.0,4.1,4.1,0.48,26,true,color.green);
    text(slide,'Shopping category',0.84,5.18,7.0,0.42,22,true);
    text(slide,money(a.shopping),8.0,5.16,4.1,0.48,26,true,color.blue);
    text(slide,'Reducing only drinks and shopping cannot close a large budget gap.',0.84,6.04,11.5,0.48,18,false,color.muted);
  }
  {
    const slide=page('Largest recorded expenses','Single entries, including trips when present',6);
    s.largest.slice(0,5).forEach((e,i)=>{
      const y=1.96+i*0.82;
      text(slide,e.description,0.84,y,7.6,0.42,20,i===0);
      text(slide,e.spent_on+(e.trip?'  ·  Trip':''),0.84,y+0.42,6.8,0.27,13,false,color.muted);
      text(slide,money(e.amount),9.12,y,3.1,0.45,21,true);
    });
  }
  {
    const next=monthName(nextMonth(s.month));
    const slide=page(next+' plan','An illustrative spending limit based on the current household budget',7);
    row(slide,'Budget after fixed costs',money(a.allowance),1.94,true);
    row(slide,'Food, groceries and snacks cap',money(a.foodTarget),2.52);
    row(slide,'Shopping cap',money(a.shoppingTarget),3.1);
    row(slide,'Other routine at this month’s pace',money(a.otherRoutine),3.68);
    text(slide,'Room for health, gifts and surprises',0.84,4.62,8.5,0.5,22,true);
    text(slide,money(a.buffer),9.18,4.61,3.15,0.5,24,true,a.buffer<0?color.red:color.green);
    text(slide,'Plan groceries weekly, try two packed lunches a week, and wait 48 hours before nonessential shopping. Keep named drinks within S$25, inside the food cap.',0.84,5.46,11.55,0.7,17,false,color.muted);
    text(slide,'If the buffer is too small for real health and family costs, review the budget or fixed commitments.',0.84,6.4,11.55,0.45,17,true,color.red);
  }
  {
    const slide=page('How to read this report','Figures come from the HHExpense household ledger',8);
    row(slide,'Entries included',String(a.entryCount),1.96);
    row(slide,'SGD estimates awaiting confirmation',String(s.unconfirmed),2.5);
    row(slide,'Largest routine days',a.topDays.map(d=>d.date.slice(8)+' '+money(d.amount)).join('  ·  '),3.04);
    text(slide,'Daily spending excludes fixed costs and trips. Description-based totals match recorded words such as “lunch” or “bubble tea”. They may miss purchases with vague descriptions.',0.84,4.13,11.55,0.85,19);
    text(slide,'The next-month plan assumes health and gift costs do not repeat. Keep a separate reserve for costs that do recur. Review amounts awaiting SGD confirmation before making firm decisions.',0.84,5.38,11.55,0.92,19);
  }
  const result=await deck.write({outputType:'base64',compression:true});
  return String(result);
}

export async function reportPresentation(s:ReportStats,expenses:ReportExpense[]){
  const analysis=analyzeReport(s,expenses);
  if(Math.abs(analysis.total-Number(s.total))>0.01)
    throw new Error('Report expenses changed while preparing the presentation. Start a new send request.');
  return reportPresentationFromAnalysis(s,analysis);
}
