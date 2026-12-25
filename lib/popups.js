// Dismiss explicit dismissal controls only; never accept terms or close an application form.
export async function dismissObstructions(page,stopped=()=>false){
 for(const frame of page.frames()){
  if(stopped())return;
  try{
   const reject=frame.getByRole('button',{name:/^(reject all|decline all|reject optional cookies|odrzuć wszystkie|odrzuć opcjonalne|отклонить все|отклонить всё|відхилити всі)$/i});
   for(const button of await reject.all())if(await button.isVisible()){await button.click({timeout:1500}).catch(()=>{});break;}
   const dialogs=frame.locator('[role="dialog"],[role="alertdialog"],dialog');
   for(const dialog of await dialogs.all()){
    if(stopped())return;if(!await dialog.isVisible())continue;
    const text=await dialog.innerText();
    if(await dialog.locator('input[type="file"],input[type="password"]').count())continue;
    const marketing=/newsletter|subscribe|cookie|подписк|розсилк|рассылк/i.test(text);
    if(!marketing&&await dialog.locator('input:not([type=hidden]),textarea,select').count())continue;
    const close=dialog.getByRole('button',{name:/^(close( modal| dialog)?|dismiss|not now|no thanks|zamknij|nie teraz|закрыть|не сейчас|закрити|не зараз|×|✕)$/i});
    if(await close.count()===1&&await close.isVisible())await close.click({timeout:1500}).catch(()=>{});
   }
   // Observed JustJoin promotion is not marked as a dialog.
   if(await frame.getByRole('heading',{name:'Create an account and search smarter',exact:true}).isVisible().catch(()=>false)){
    const close=frame.getByRole('button',{name:'Close',exact:true});if(await close.count()===1)await close.click({timeout:1500}).catch(()=>{});
   }
  }catch(error){if(!frame.isDetached()&&page.isClosed())return;}
 }
}
