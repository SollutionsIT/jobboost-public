// Append a user-selected batch without reusing or closing existing pages.
export async function appendTabs(context,jobs,resolveDestination,onOpen,stopped,onError=(_job,error)=>{throw error;}){
 const opened=[];
 for(const job of jobs){
  if(stopped())break;
  try{
   const destination=await resolveDestination(job);
   if(stopped())break;
   const page=await context.newPage();
   await page.goto(destination,{waitUntil:'domcontentloaded',timeout:30000});
   opened.push(job.id);onOpen(job.id);
  }catch(error){if(stopped())break;onError(job,error);}
 }
 return opened;
}
