import {describe,expect,it} from 'vitest'
import {beginReportSend,completeReportSend,reportSendKey} from './report-send'

describe('report send retries',()=>{
  it('reuses a partially completed request and starts a new one only after completion',()=>{
    const values=new Map<string,string>()
    const storage={getItem:(key:string)=>values.get(key) || null,setItem:(key:string,value:string)=>{values.set(key,value)},removeItem:(key:string)=>{values.delete(key)}}
    const key=reportSendKey('home','2026-11-01')
    expect(beginReportSend(storage,key,()=>'first')).toBe('first')
    completeReportSend(storage,key,'partial')
    expect(beginReportSend(storage,key,()=>'second')).toBe('first')
    completeReportSend(storage,key,'accepted')
    expect(beginReportSend(storage,key,()=>'second')).toBe('second')
    expect(beginReportSend(storage,reportSendKey('home','2026-10-01'),()=>'third')).toBe('third')
  })
})
