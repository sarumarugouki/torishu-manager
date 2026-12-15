export const runtime={client:null,repo:null,membership:null,demo:false,onLogout:null};
export function canManage(role){return ['owner','manager'].includes(role);}
export function canNavigate(role,page){return canManage(role)&&(!['settings','products','users','migration'].includes(page)||role==='owner');}
