// Use the existing tomHRM CV uploader. The final application is always manual.
export async function uploadTomCV(cv){
 if(location.hostname!=='tomhrm.app'||!location.pathname.startsWith('/ats/Izut8s/jobs/'))throw Error('Unexpected employer site');
 const form=document.querySelector('form[action^="/_uploader/cvapplicants/upload"]');
 if(!form?.dropzone?.addFile)throw Error('CV uploader is not ready. Attach CV manually.');
 if(form.querySelector('.dz-success'))return {uploaded:true};
 const file=new File([Uint8Array.from(atob(cv.base64),c=>c.charCodeAt(0))],cv.name,{type:cv.type});
 return new Promise((resolve,reject)=>{const d=form.dropzone;const cleanup=()=>{clearTimeout(timer);d.off('success',ok);d.off('error',bad);};const ok=f=>{if(f!==file)return;cleanup();resolve({uploaded:true});};const bad=f=>{if(f!==file)return;cleanup();reject(Error('Employer CV upload failed. Attach CV manually.'));};const timer=setTimeout(()=>{cleanup();reject(Error('CV upload was not confirmed. Review the employer form.'));},20000);d.on('success',ok);d.on('error',bad);d.addFile(file);});
}
