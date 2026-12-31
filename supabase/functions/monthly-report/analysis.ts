import type {ReportStats} from './report.ts';

export interface ReportExpense {
  spent_on:string;
  description:string;
  amount_sgd:number;
  category_name:string;
  is_fixed:boolean;
  trip_id:string|null;
  sgd_confirmed:boolean;
}

const round=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
const normalized=(s:string)=>s.trim().toLowerCase().replace(/\s+/g,' ');

export function analyzeReport(s:ReportStats,expenses:ReportExpense[]){
  const posted=expenses.filter(e=>!e.trip_id);
  const routine=posted.filter(e=>!e.is_fixed);
  const sum=(rows:ReportExpense[])=>round(rows.reduce((n,e)=>n+Number(e.amount_sgd),0));
  const named=(test:(name:string)=>boolean)=>{
    const rows=routine.filter(e=>test(normalized(e.description)));
    return {amount:sum(rows),count:rows.length};
  };
  const category=(name:string)=>sum(routine.filter(e=>normalized(e.category_name)===name));
  const bubbleTea=named(name=>/\b(bubble\s*tea|boba|bbt)\b/.test(name));
  const coffee=named(name=>/\b(coffee|latte|cappuccino|espresso)\b/.test(name));
  const drinks=named(name=>/\b(drinks?|beverages?)\b/.test(name) && !/\b(bubble\s*tea|boba|bbt|coffee|latte|cappuccino|espresso)\b/.test(name));
  const lunch=named(name=>/\blunch\b/.test(name));
  const dinner=named(name=>/\bdinner\b/.test(name));
  const food=round(category('food & drink')+category('grocery')+category('snack'));
  const shopping=category('shopping');
  const health=category('health'),gifts=category('occasional (gift)');
  const allowance=round(Number(s.budget)-Number(s.fixed));
  const daily=Number(s.daily);
  const nonIrregular=round(daily-health-gifts);
  const foodTarget=Math.floor(food*0.8/10)*10;
  const shoppingTarget=Math.min(shopping,50);
  const otherRoutine=round(nonIrregular-food-shopping);
  const buffer=round(allowance-foodTarget-shoppingTarget-otherRoutine);
  const days=new Date(Date.UTC(Number(s.month.slice(0,4)),Number(s.month.slice(5,7)),0)).getUTCDate();
  const byDay=Array.from({length:days},(_,i)=>{
    const date=s.month.slice(0,8)+String(i+1).padStart(2,'0');
    return {date,amount:sum(routine.filter(e=>e.spent_on===date))};
  });
  const topDays=[...byDay].sort((a,b)=>b.amount-a.amount || a.date.localeCompare(b.date)).slice(0,3);
  return {total:sum(posted),entryCount:posted.length,unconfirmed:posted.filter(e=>!e.sgd_confirmed).length,
    foodDrink:category('food & drink'),grocery:category('grocery'),snack:category('snack'),food,shopping,health,gifts,
    bubbleTea,coffee,drinks,lunch,dinner,allowance,nonIrregular,foodTarget,shoppingTarget,otherRoutine,buffer,
    dailyAverage:round(daily/days),topDays};
}
