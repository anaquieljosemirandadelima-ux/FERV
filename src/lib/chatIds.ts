// O id da conversa é "remetente:destinatário"; dá para saber o contato sem esperar o servidor (o servidor confirma depois).
export function peerFromId(id:string,uid:string){const p=id.split(':');return p.length===2&&p[0]!==p[1]&&p.includes(uid)?(p[0]===uid?p[1]:p[0]):'';}
