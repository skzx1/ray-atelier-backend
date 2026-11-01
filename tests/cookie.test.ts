import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sessionCookieSecure} from '../src/lib/security';

test('HTTP loopback origins allow sessions in production Docker builds',()=>{
 for(const url of ['http://127.0.0.1:3100','http://localhost:3100','http://[::1]:3100'])assert.equal(sessionCookieSecure(url,'production'),false);
});
test('HTTPS origins always retain Secure cookies in production',()=>{
 for(const url of ['https://ray.example','https://localhost:3100'])assert.equal(sessionCookieSecure(url,'production'),true);
});
test('remote HTTP and loopback lookalikes cannot disable Secure cookies',()=>{
 for(const url of ['http://ray.example','http://127.0.0.1.example','http://localhost.example','http://192.168.1.2:3100'])assert.equal(sessionCookieSecure(url,'production'),true);
});
test('missing or malformed production origin keeps the secure default',()=>{
 for(const url of ['', 'invalid', undefined])assert.equal(sessionCookieSecure(url,'production'),true);
});
