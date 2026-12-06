export default async (req) => {
  const h = {'content-type':'application/json','cache-control':'public, max-age=300'};
  const id = (new URL(req.url).searchParams.get('id')||'').replace(/\D/g,'');
  if (id.length < 6 || id.length > 14) return new Response(JSON.stringify({error:'bad id'}),{status:400,headers:h});
  const key = process.env.NICK_KEY;
  if (!key) return new Response(JSON.stringify({error:'no key'}),{status:500,headers:h});
  const region = process.env.NICK_REGION || 'ru';
  const ep = process.env.NICK_EP || 'bhau';
  try {
    const r = await fetch(`http://siambhau69.eu.cc/freefireinfo/${ep}?uid=${id}&region=${region}&key=${encodeURIComponent(key)}`);
    const j = await r.json();
    const name = (j && j.Account && j.Account.Nickname) || (j && j.basicInfo && j.basicInfo.nickname);
    return new Response(JSON.stringify(name ? {name} : {error:'not found'}),{status:name?200:404,headers:h});
  } catch (e) {
    return new Response(JSON.stringify({error:'fail'}),{status:502,headers:h});
  }
};
