'use strict';
// Vercel Function: FERV chat V3 relay. See server/chat-v3/vercel.cjs.
const {createVercelAdapter}=require('../server/chat-v3/vercel.cjs');
const adapter=createVercelAdapter();
module.exports=(req,res)=>adapter.api(req,res);
