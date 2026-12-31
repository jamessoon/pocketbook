import {describe,expect,it} from 'vitest';
import JSZip from 'jszip';
import {analyzeReport,type ReportExpense} from './analysis';
import {reportPresentation} from './presentation';
import type {ReportStats} from './report';

const expenses:ReportExpense[]=[
  {spent_on:'2026-11-01',description:'Rental',category_name:'House',amount_sgd:2800,is_fixed:true,trip_id:null,sgd_confirmed:true},
  {spent_on:'2026-11-02',description:'Lunch',category_name:'Food & drink',amount_sgd:20,is_fixed:false,trip_id:null,sgd_confirmed:true},
  {spent_on:'2026-11-03',description:'Bubble tea',category_name:'Snack',amount_sgd:5.5,is_fixed:false,trip_id:null,sgd_confirmed:true},
  {spent_on:'2026-11-04',description:'Coffee',category_name:'Food & drink',amount_sgd:4.5,is_fixed:false,trip_id:null,sgd_confirmed:true},
  {spent_on:'2026-11-05',description:'Drink',category_name:'Food & drink',amount_sgd:3,is_fixed:false,trip_id:null,sgd_confirmed:true},
  {spent_on:'2026-11-06',description:'Clothes',category_name:'Shopping',amount_sgd:40,is_fixed:false,trip_id:null,sgd_confirmed:true},
  {spent_on:'2026-11-07',description:'FairPrice',category_name:'Grocery',amount_sgd:50,is_fixed:false,trip_id:null,sgd_confirmed:false},
  {spent_on:'2026-11-08',description:'Taxi',category_name:'Transport',amount_sgd:12,is_fixed:false,trip_id:'trip-1',sgd_confirmed:true},
];
const stats:ReportStats={month:'2026-11-01',budget:4500,total:2923,fixed:2800,daily:123,previous:2800,unconfirmed:1,days_over:0,
  categories:[{id:'house',name:'House',icon:'home',amount:2800,previous:2800,prior_average:2800},{id:'food',name:'Food & drink',icon:'tools-kitchen',amount:27.5,previous:0,prior_average:0},
    {id:'grocery',name:'Grocery',icon:'basket',amount:50,previous:0,prior_average:0},{id:'shop',name:'Shopping',icon:'shopping-bag',amount:40,previous:0,prior_average:0},
    {id:'snack',name:'Snack',icon:'cookie',amount:5.5,previous:0,prior_average:0}],
  largest:[{description:'Rental',icon:'home',amount:2800,spent_on:'2026-11-01',trip:false}],trips:[{name:'Holiday',amount:12}]};

describe('monthly PowerPoint report',()=>{
  it('counts named drinks, lunches and shopping without counting trips or fixed bills as daily spending',()=>{
    const result=analyzeReport(stats,expenses);
    expect(result.total).toBe(2923);
    expect(result.food).toBe(83);
    expect(result.shopping).toBe(40);
    expect(result.lunch).toEqual({amount:20,count:1});
    expect(result.bubbleTea).toEqual({amount:5.5,count:1});
    expect(result.coffee).toEqual({amount:4.5,count:1});
    expect(result.drinks).toEqual({amount:3,count:1});
    expect(result.unconfirmed).toBe(1);
  });
  it('produces a PowerPoint ZIP with the requested spending analysis',async()=>{
    const base64=await reportPresentation(stats,expenses);
    expect(base64.startsWith('UEsDB')).toBe(true);
    expect(Buffer.from(base64,'base64').length).toBeGreaterThan(10000);
    const zip=await JSZip.loadAsync(Buffer.from(base64,'base64'));
    const categorySlide=await zip.file('ppt/slides/slide3.xml')?.async('string');
    expect(categorySlide).toContain('Food &amp; drink');
    expect(categorySlide).toContain('Shopping');
    expect(zip.file('ppt/charts/chart1.xml')).toBeNull();
  });
});
