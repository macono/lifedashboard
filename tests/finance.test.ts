import { describe, it, expect } from "vitest";
import { currentAccounts, financeTotals, latestSnapshot, displayActivity, numeric, money } from "@/lib/data/finance";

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
});
