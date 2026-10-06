import { randomBytes, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';
import { one, type DB } from './db';
import type { User } from './types';
const scrypt=promisify(scryptCallback);
export class AppError extends Error {constructor(message:string,public status=400){super(message);}}
export async function hashPassword(password:string){const salt=randomBytes(16).toString('hex');const hash=await scrypt(password,salt,64) as Buffer;return `${salt}:${hash.toString('hex')}`;}
export async function checkPassword(password:string,stored:string){const [salt,hex]=stored.split(':');if(!salt||!hex)return false;const hash=await scrypt(password,salt,64) as Buffer;const compare=Buffer.from(hex,'hex');return hash.length===compare.length&&timingSafeEqual(hash,compare);}
export const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
