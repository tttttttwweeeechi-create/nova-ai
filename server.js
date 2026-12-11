import express from "express";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
dotenv.config();
const app=express();
const root=path.dirname(fileURLToPath(import.meta.url));
app.use(express.json({limit:"2mb"}));
app.use(express.static(path.join(root,"public")));
app.post("/api/chat",async(req,res)=>{
 try{
  const {messages,mode="chat",memory=""}=req.body??{};
  if(!Array.isArray(messages)||!messages.length)return res.status(400).json({error:"Please send a message first."});
  if(!process.env.AI_API_KEY||process.env.AI_API_KEY==="YOUR_PRIVATE_API_KEY")return res.status(503).json({error:"NOVA's AI brain is not connected. Add a private AI API key in your hosting environment."});
  const prompts={
   chat:"You are NOVA, a helpful, thoughtful general-purpose AI assistant. Be clear, accurate, friendly, and honest about uncertainty.",
   code:"You are NOVA Code, an expert programming assistant. Write maintainable code, explain solutions, debug carefully, and ask for missing technical details.",
   study:"You are NOVA Study, a patient tutor. Explain concepts step by step with examples and help the learner understand."
  };
  const base=(process.env.AI_BASE_URL||"").replace(/\/$/,"");
  const response=await fetch(base+"/chat/completions",{method:"POST",headers:{"Authorization":"Bearer "+process.env.AI_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({model:process.env.AI_MODEL||"llama-3.3-70b-versatile",messages:[{role:"system",content:(prompts[mode]||prompts.chat)+(memory?"\n\nUseful user context:\n"+String(memory).slice(0,3000):"")},...messages.slice(-24)],temperature:.65})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)return res.status(response.status).json({error:data.error?.message||"AI provider error."});
  res.json({reply:data.choices?.[0]?.message?.content||"I couldn't generate a reply."});
 }catch{return res.status(500).json({error:"NOVA couldn't reach the AI provider. Check server settings."});}
});
app.get("*",(_req,res)=>res.sendFile(path.join(root,"public","index.html")));
const port=Number(process.env.PORT||3000);
app.listen(port,()=>console.log("NOVA AI running on port "+port));