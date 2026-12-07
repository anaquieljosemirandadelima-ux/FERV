'use strict';
// Vercel Cron (once a day on Hobby): bounded outbox, call, retention and deletion drains.
const {createVercelAdapter}=require('../server/chat-v3/vercel.cjs');
const adapter=createVercelAdapter();
module.exports=(req,res)=>adapter.cron(req,res);
