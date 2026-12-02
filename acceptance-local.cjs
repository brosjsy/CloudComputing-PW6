const assert = require('node:assert/strict');
const base = 'http://127.0.0.1:3000/api';
const A = 'tok_A_f7e2c1', B = 'tok_B_9d4b83';
const evidence = [];
async function request(method, path, token, body) {
  const res = await fetch(base + path, {method, headers: {authorization: 'Bearer ' + token, 'content-type': 'application/json'}, ...(body ? {body: JSON.stringify(body)} : {})});
  const data = await res.json();
  evidence.push({method, path, tenant: token === A ? 'A' : 'B', body, status: res.status, response: data});
  return {status: res.status, data};
}
async function main() {
  const startA = await request('GET','/me',A);
  const startB = await request('GET','/me',B);
  assert.equal(startA.status, 200);
  assert.equal(startB.status, 200);
  assert.equal(startA.data.usedToday, 0, 'Tenant A must start with zero bookings today. Remove the data volume and start again.');
  assert.equal(startB.data.usedToday, 0, 'Tenant B must start with zero bookings today. Remove the data volume and start again.');
  assert.equal((await request('GET','/bookings',A)).data.length, 0);
  assert.equal((await request('GET','/bookings',B)).data.length, 0);
  const create = (token, n) => request('POST','/bookings',token,{service:'Synthetic service '+n,customer:'Test customer',slot:'2026-12-10T10:00'});
  const a = await create(A,1), b = await create(B,1);
  assert.equal(a.status,201); assert.equal(b.status,201);
  for (const [token, id] of [[A,a.data.id],[B,b.data.id]]) {
    let record = await request('GET','/bookings/'+id,token); assert.equal(record.status,200);
    for (let n=0;n<4;n++) { record=await request('POST','/bookings/'+id+'/advance',token,{note:'Test'}); assert.equal(record.status,200); }
    record=await request('POST','/bookings/'+id+'/review',token,{rating:5,comment:'Synthetic test'}); assert.equal(record.data.status,'confirmed_by_customer');
  }
  const before=await request('GET','/bookings/'+b.data.id,B);
  assert.equal((await request('GET','/bookings/'+b.data.id,A)).status,404);
  assert.equal((await request('POST','/bookings/'+b.data.id+'/advance',A,{note:'unauthorized'})).status,404);
  assert.equal((await request('POST','/bookings/'+b.data.id+'/review',A,{rating:5,comment:'unauthorized'})).status,404);
  const after=await request('GET','/bookings/'+b.data.id,B); assert.deepEqual(after.data,before.data);
  assert.equal((await create(A,2)).status,201); assert.equal((await create(A,3)).status,201);
  assert.equal((await create(A,4)).status,429); assert.equal((await request('GET','/me',A)).data.usedToday,3);
  for (let n=2;n<=4;n++) assert.equal((await create(B,n)).status,201);
  assert.equal((await request('GET','/me',B)).data.usedToday,4);
  const alist=await request('GET','/bookings',A), blist=await request('GET','/bookings',B);
  assert.ok(alist.data.every(x=>x.tenantId==='tenant-a')); assert.ok(blist.data.every(x=>x.tenantId==='tenant-b'));
  console.log('PASS: both complete workflow; cross-tenant read and changes rejected; B intact; Free 3/3 then 429; Pro fourth succeeds; tenant lists isolated.');
}
main().catch(e=>{console.error('FAIL:', e.stack);process.exitCode=1}).finally(()=>require('node:fs').writeFileSync('acceptance-local-results.json',JSON.stringify(evidence,null,2)));
