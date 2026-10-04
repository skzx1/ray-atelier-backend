// These credentials belong exclusively to the public demonstration store.
export const demoAccounts = {
 seller: {username:'seller_demo',password:'SellerDemo2026!'},
 customer: {username:'customer_demo',password:'CustomerDemo2026!'},
} as const;
export const isDemoAccount = (username:string) => Object.values(demoAccounts).some(a=>a.username===username);
