export type RecipientDelivery={email:string;status:'accepted'|'already_accepted'|'pending'|'removed';error?:string}

export const reportSendKey=(household:string,month:string)=>'hhexpense:report-send:'+household+':'+month

export function beginReportSend(storage:Pick<Storage,'getItem'|'setItem'>,key:string,newId:()=>string=()=>crypto.randomUUID()){
  const requestId=storage.getItem(key) || newId()
  storage.setItem(key,requestId)
  return requestId
}

export function completeReportSend(storage:Pick<Storage,'removeItem'>,key:string,status:string){
  if(['accepted','already_sent','saved'].includes(status))storage.removeItem(key)
}
