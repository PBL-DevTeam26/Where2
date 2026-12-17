import express from 'express';
import cors from 'cors';
import { pool } from './db.js';
import { activeMvpPlaces, MVP_CATALOG_V23 } from './mvp-catalog.js';
import { mvpPreferenceRouter, preferenceProgress } from './mvp-preferences.js';
import { rankMvpCatalog } from './mvp-recommendations.js';

const sendError = (res, status, code, message) => res.status(status).json({error:{code,message}});

export function createApp() {
 const app=express();
 app.use(cors()); // Local demo only. Configure origin and authentication before production.
 app.use(express.json({limit:'64kb'}));
 app.get('/health',(_req,res)=>res.json({status:'ok',service:'explorexp-api'}));
 app.get('/api/v1/instance',async(_req,res,next)=>{
  try{
   const r=await pool.query('SELECT id FROM app_instance WHERE singleton=true');
   if(!r.rows.length)return sendError(res,503,'MIGRATION_REQUIRED','Run npm run db:bootstrap before using the app');
   res.set('Cache-Control','no-store').json({instanceId:r.rows[0].id});
  }catch(e){next(e)}
 });

 app.post('/api/v1/demo-users',async(_req,res,next)=>{
  try {
   const r=await pool.query("INSERT INTO users(display_name) VALUES('Explorer') RETURNING id");
   res.status(201).json({userId:r.rows[0].id,mode:'anonymous_demo'});
  }catch(e){next(e)}
 });
 async function requireUser(req,res,next) {
  const id=req.header('X-Explore-User');
  if(!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))
   return sendError(res,401,'USER_REQUIRED','Create a demo user before calling this endpoint');
  try {
   const r=await pool.query('SELECT id FROM users WHERE id=$1',[id]);
   if(!r.rowCount)return sendError(res,401,'UNKNOWN_USER','Demo user not found');
   req.userId=id;
   next();
  } catch(e) { next(e); }
 }

 app.use('/api/v1/preference-profile', requireUser, mvpPreferenceRouter());
 app.get('/api/v1/me/progress',requireUser,async(req,res)=>{
  res.set('Cache-Control', 'no-store');
  res.json(await preferenceProgress(pool, req.userId));
 });
 app.get('/api/v1/places',requireUser,async(_req,res)=>{
  const catalog=await activeMvpPlaces(pool);
  if(catalog?.version !== MVP_CATALOG_V23)
   return sendError(res,503,'CATALOG_REQUIRED','Katalog v2.3 er ikke klargjort.');
  res.json(catalog.items);
 });
 app.get('/api/v1/recommendations',requireUser,async(req,res)=>{
  res.set('Cache-Control', 'no-store');
  const catalog=await activeMvpPlaces(pool);
  if(catalog?.version !== MVP_CATALOG_V23)
   return sendError(res,503,'CATALOG_REQUIRED','Katalog v2.3 er ikke klargjort.');
  res.json(await rankMvpCatalog(pool, req.userId, catalog));
 });
 app.use('/api/v1', (_req,res)=>sendError(res,404,'NOT_FOUND','Endpoint not found'));
 app.use((err,_req,res,_next)=>{console.error(err);sendError(res,500,'INTERNAL_ERROR','An internal error occurred')});
 return app;
}
