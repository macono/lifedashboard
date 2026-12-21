import { describe, it, expect } from "vitest";
import { currentAccounts, financeTotals, latestSnapshot, displayActivity, numeric, money, groupedAccounts, balanceMagnitude, accountSlices, linkedBalanceHistory } from "@/lib/data/finance";

describe("finance snapshots",()=>{
  const row=(type:string,balance:unknown,date="2026-12-20",currency="USD")=>({account_type:type,currency,metadata:{kind:"linked_account_snapshot",capture_date:date,balance}});
  it("uses the most recent capture, excluding older or unrelated records",()=>{
    const set=currentAccounts([row("investment",100),row("depository",20,"2026-12-21"),row("credit",-4,"2026-12-21"),{metadata:{kind:"other"}}]);
    expect(set.capture).toBe("2026-12-21");expect(set.accounts.length).toBe(2);
  });
  it("computes totals from signed net balances in integer cents",()=>{
    const result=financeTotals([row("depository",10.01),row("investment","100.02"),row("credit",-3.03),row("loan",-60),row("credit",0),row("investment",null),row("depository",50,"2026-12-20","EUR")]);
    expect(result).toEqual({cash:10.01,investments:100.02,assets:110.03,liabilities:63.03,net:47,included:5,excluded:2});
  });
  it("does not equate unavailable balances with zero",()=>{
    expect(numeric(null)).toBeNull();expect(numeric("")).toBeNull();expect(money(null)).toBe("Unavailable");expect(financeTotals([row("investment",null)]).net).toBeNull();expect(financeTotals([row("credit",0)]).net).toBe(0);
  });
  it("selects the latest saved posted-activity snapshot and preserves counts and coverage",()=>{
    const old={as_of_date:"2026-12-01",metadata:{kind:"posted_activity_summary"}};
    const latest={as_of_date:"2026-12-20",metadata:{kind:"posted_activity_summary",date_start:"2026-12-01",date_end:"2026-12-20",count:6,outflow:30,credits:10,history_complete:false,categories:[{name:"travel",outflow:5},{name:"transfers",outflow:25}]}};
    const snapshot=displayActivity(latestSnapshot([old,latest],"posted_activity_summary"));
    expect(snapshot?.complete).toBe(false);expect(snapshot?.count).toBe(6);expect(snapshot?.categories[0].name).toBe("transfers");expect(snapshot?.outflow).toBe(30);
  });
  it("groups every account once including zero, unknown, and non-USD balances",()=>{
    const accounts=[row("investment",100),row("depository",10),row("credit",0),row("loan",-50),row("other",null),row("investment",999,"2026-12-20","EUR")];
    const groups=groupedAccounts(accounts);
    expect(groups.flatMap(g=>g.rows)).toHaveLength(accounts.length);
    const investments=groups.find(g=>g.label==="Investments & retirement")!;
    expect(investments.max).toBe(100);
    expect(investments.comparable).toBe(false);
    expect(balanceMagnitude(accounts[5],investments.max)).toBeNull();
    expect(balanceMagnitude(accounts[2],50)).toBe(0);
    expect(balanceMagnitude(accounts[3],50)).toBe(100);
    expect(accountSlices(accounts,"assets").map(a=>a.value)).toEqual([100,10]);
    expect(accountSlices(accounts,"liabilities").map(a=>a.value)).toEqual([50]);
  });
  it("charts only actual USD net balance snapshots in date order, retaining negative and zero values",()=>{
    const point=(date:string,value:unknown,role="net")=>({as_of_date:date,value,currency:"USD",metadata:{kind:"linked_balance_summary",role}});
    expect(linkedBalanceHistory([point("2026-12-20",120),point("2026-12-19",-3),point("2026-12-18",0),point("2026-12-17",null),point("2026-12-16",100,"assets")])).toEqual([{date:"2026-12-18",value:0},{date:"2026-12-19",value:-3},{date:"2026-12-20",value:120}]);
  });
});
