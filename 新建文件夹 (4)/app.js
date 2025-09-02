/* ========== kk之家 · app.js（API 版） ==========
 * - 路由：#/、#/index、#/submit、#/admin、#/about、#/post/<id>
 * - 首页：固定标签，调用后端分页接口
 * - 发帖：POST /api/posts（图片 base64，可后续换对象存储）
 * - 详情：GET /api/posts/:id + /api/comments?postId=...
 * - 评论：POST /api/comments；管理台可删评论
 * - 管理：审核/置顶/删帖（需 x-admin-key），评论管理（搜索/删除）
 */

/* ---------------- 基础配置 ---------------- */
const API_BASE = 'https://你的-railway-后端域名'; // ← 改成你的后端域名
const PAGE_SIZE = 9;
const DEFAULT_TAGS = ['资源','预警','项目','科普','币圈'];

/* ---------------- 管理口令门禁（前端可见性，后端才是真鉴权） ---------------- */
const ADMIN_KEY_STORAGE = 'kk_admin_key';
const getAdminKey = () => localStorage.getItem(ADMIN_KEY_STORAGE) || '';
const setAdminKey = (v) => v ? localStorage.setItem(ADMIN_KEY_STORAGE, v) : localStorage.removeItem(ADMIN_KEY_STORAGE);
const isAdmin = () => !!getAdminKey();
async function verifyAdminKey(k){
  const r = await fetch(`${API_BASE}/api/admin/verify`, { headers: { 'x-admin-key': k } });
  return r.ok;
}
function updateAdminUI(){
  const adminNav = document.querySelector('a[data-route="admin"]');
  adminNav?.classList.toggle('hidden', !isAdmin());
}
window.adminLogout = function(){ setAdminKey(''); updateAdminUI(); location.hash = '#/'; };

/* ---------------- 工具方法 ---------------- */
const $  = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
const fmtDate = (iso) => new Date(iso).toLocaleDateString();
const escapeHTML = (str='') => str.replace(/[&<>"']/g, s=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;', "'":'&#39;' }[s]));

/* ---------------- API ---------------- */
async function apiList({status='', tag='', category='', q='', page=1, pageSize=PAGE_SIZE}={}){
  const qs = new URLSearchParams();
  if(status) qs.set('status', status);
  if(tag) qs.set('tag', tag);
  if(category) qs.set('category', category);
  if(q) qs.set('q', q);
  qs.set('page', page);
  qs.set('pageSize', pageSize);
  const r = await fetch(`${API_BASE}/api/posts?${qs.toString()}`);
  if(!r.ok) throw new Error('list failed');
  return r.json(); // {items, total, page, pages}
}
async function apiCreatePost(post){
  const r = await fetch(`${API_BASE}/api/posts`, {
    method: 'POST',
    headers: { 'Content-Type':'application/json' },
    body: JSON.stringify(post)
  });
  if(!r.ok) throw new Error('create failed');
  return r.json();
}
async function apiGetPost(id){
  const r = await fetch(`${API_BASE}/api/posts/${id}`);
  if(!r.ok) throw new Error('not found');
  return r.json();
}
async function apiPatchPost(id, data){
  const r = await fetch(`${API_BASE}/api/posts/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type':'application/json', 'x-admin-key': getAdminKey() },
    body: JSON.stringify(data)
  });
  if(!r.ok) throw new Error('patch failed');
  return r.json();
}
async function apiDeletePost(id){
  const r = await fetch(`${API_BASE}/api/posts/${id}`, {
    method: 'DELETE',
    headers: { 'x-admin-key': getAdminKey() }
  });
  if(!r.ok) throw new Error('delete failed');
}
async function apiListComments(postId){
  const r = await fetch(`${API_BASE}/api/comments?postId=${encodeURIComponent(postId)}`);
  if(!r.ok) throw new Error('comments failed');
  return r.json(); // [{id,postId,author,content,date}]
}
async function apiCreateComment({postId, author, content}){
  const r = await fetch(`${API_BASE}/api/comments`, {
    method: 'POST',
    headers: { 'Content-Type':'application/json' },
    body: JSON.stringify({ postId, author, content })
  });
  if(!r.ok) throw new Error('comment failed');
  return r.json();
}
async function apiDeleteComment(id){
  const r = await fetch(`${API_BASE}/api/comments/${id}`, {
    method: 'DELETE',
    headers: { 'x-admin-key': getAdminKey() }
  });
  if(!r.ok) throw new Error('delete comment failed');
}

/* ---------------- 主题/菜单 ---------------- */
$('#themeToggle')?.addEventListener('click', ()=>{
  const nowDark = document.documentElement.classList.toggle('dark');
  localStorage.setItem('theme', nowDark? 'dark':'light');
});
$('#menuBtn')?.addEventListener('click', ()=> $('#mobileMenu')?.classList.toggle('hidden'));
(function bootTheme(){ if(localStorage.getItem('theme')==='dark') document.documentElement.classList.add('dark'); })();

/* ---------------- 路由 ---------------- */
const state = { q:'', tag:'全部', page:1, route:'home', postId:null };
function parseRoute(){
  const hash = location.hash || '#/';
  const path = hash.slice(2);
  if(path.startsWith('post/')) return { name:'post', id:path.split('/')[1]||null };
  return { name: path || 'home' };
}
function setRoute(){
  const r = parseRoute();
  state.route = r.name; state.postId = r.id || null;

  // 路由守卫：管理台需要口令
  if (state.route === 'admin' && !isAdmin()) {
    alert('请先输入管理口令');
    location.hash = '#/';
    return;
  }

  $('#searchBar')   ?.classList.toggle('hidden', state.route!=='home');
  $('#listSection') ?.classList.toggle('hidden', state.route!=='home');
  $('#paginator')   ?.classList.toggle('hidden', state.route!=='home');
  $('#indexSection')?.classList.toggle('hidden', state.route!=='index');
  $('#submitSection')?.classList.toggle('hidden', state.route!=='submit');
  $('#adminSection') ?.classList.toggle('hidden', state.route!=='admin');
  $('#aboutSection') ?.classList.toggle('hidden', state.route!=='about');
  $('#postSection')  ?.classList.toggle('hidden', state.route!=='post');

  $$('a[data-route]').forEach(a=>{
    const active = a.dataset.route===state.route;
    a.classList.toggle('bg-zinc-900', active);
    a.classList.toggle('text-white', active);
    a.classList.toggle('dark:bg-zinc-100', active);
    a.classList.toggle('dark:text-zinc-900', active);
  });

  if(state.route==='home')   renderHome();
  if(state.route==='index')  renderIndex();
  if(state.route==='submit') renderSubmitInit();
  if(state.route==='admin')  renderAdmin();
  if(state.route==='post')   renderPostPage(state.postId);
}
addEventListener('hashchange', setRoute);

// 点击“管理台”时若未登录则弹口令
document.querySelector('a[data-route="admin"]')?.addEventListener('click', async (e)=>{
  if(!isAdmin()){
    e.preventDefault();
    const k = prompt('请输入管理口令');
    if(!k) return;
    const ok = await verifyAdminKey(k).catch(()=>false);
    if(!ok){ alert('口令错误'); return; }
    setAdminKey(k);
    updateAdminUI();
    location.hash = '#/admin';
  }
});
updateAdminUI();

/* ---------------- 首页：搜索/筛选/分页 ---------------- */
$('#q')?.addEventListener('input', (e)=>{ state.q=e.target.value; state.page=1; renderHome(); });
$('#clearBtn')?.addEventListener('click', ()=>{ state.q=''; $('#q').value=''; state.tag='全部'; state.page=1; renderHome(); });
function bindFixedTagChips(){
  $$('#tagChips button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      state.tag = btn.dataset.tag; state.page=1; renderHome();
    });
  });
}
bindFixedTagChips();

async function renderHome(){
  // 激活样式
  $$('#tagChips button').forEach(btn=>{
    const active = btn.dataset.tag===state.tag;
    btn.classList.toggle('bg-zinc-900', active);
    btn.classList.toggle('text-white', active);
    btn.classList.toggle('dark:bg-zinc-100', active);
    btn.classList.toggle('dark:text-zinc-900', active);
  });

  // API 过滤：status 固定 approved；tag 为固定五个之一时传入；category 同理；q 为全文检索
  const tag = (state.tag!=='全部' && DEFAULT_TAGS.includes(state.tag)) ? state.tag : '';
  const category = (DEFAULT_TAGS.includes(state.tag)) ? state.tag : '';
  const { items, total, page, pages } = await apiList({
    status:'approved', tag, category, q:state.q, page:state.page, pageSize:PAGE_SIZE
  });

  $('#listSection').innerHTML = items.length ? items.map(card).join('') :
    `<div class="col-span-full text-center text-zinc-500 py-10">暂无内容</div>`;

  $$('[data-open]').forEach(el=>{
    el.addEventListener('click', ()=>{ location.hash = '#/post/'+el.getAttribute('data-open'); });
  });

  $('#paginator').innerHTML = `
    <div class="text-sm text-zinc-500">共 ${total} 条 · 第 ${page}/${pages} 页</div>
    <div class="flex gap-2">
      <button id="prevBtn" class="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800" ${page===1?'disabled':''}>上一页</button>
      <button id="nextBtn" class="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800" ${page===pages?'disabled':''}>下一页</button>
    </div>`;
  $('#prevBtn')?.addEventListener('click', ()=>{ state.page=Math.max(1,page-1); renderHome(); });
  $('#nextBtn')?.addEventListener('click', ()=>{ state.page=Math.min(pages,page+1); renderHome(); });
}
function card(item){
  const tags = (item.tags||[]).map(t=>`<span class="text-xs px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800">${escapeHTML(t)}</span>`).join(' ');
  const cat  = item.category ? `<span class="text-xs px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-900/40">#${escapeHTML(item.category)}</span>` : '';
  const pin  = item.pinned ? `<span class="text-xs px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40">置顶</span>` : '';
  const first = (item.images||[])[0];
  const img = first ? `<img data-open="${item.id}" src="${first}" alt="${escapeHTML(item.title)}" class="w-full aspect-video object-cover rounded-xl mb-3 cursor-pointer">` : '';
  return `
  <article class="rounded-2xl border border-zinc-200 dark:border-zinc-800 p-4 bg-white/60 dark:bg-zinc-900/60">
    ${img}
    <h3 class="font-semibold text-lg leading-snug cursor-pointer hover:underline" data-open="${item.id}">${escapeHTML(item.title)}</h3>
    <div class="mt-1 text-sm text-zinc-500">${fmtDate(item.date)} · ${escapeHTML(item.author||'匿名')} ${cat} ${pin}</div>
    <p class="mt-2 text-sm text-zinc-700 dark:text-zinc-300">${escapeHTML(item.summary||'')}</p>
    <div class="mt-3 flex items-center justify-between">
      <div class="flex gap-2">${tags}</div>
      <button class="text-sm underline" data-open="${item.id}">详情</button>
    </div>
  </article>`;
}

/* ---------------- 索引页（取 approved 的较大页） ---------------- */
async function renderIndex(){
  const { items } = await apiList({ status:'approved', page:1, pageSize:200 });
  const groups = {};
  items.forEach(it=>{
    (it.tags||[]).forEach(t=>{ (groups[t] ||= []).push(it); });
    if(it.category){ (groups['#'+it.category] ||= []).push(it); }
  });
  const html = Object.entries(groups).sort(([a],[b])=>a.localeCompare(b)).map(([tag, arr])=>{
    const list = arr.map(it=>`<li><a class="hover:underline" href="#/post/${it.id}">${escapeHTML(it.title)}</a> <span class="text-xs text-zinc-500">(${fmtDate(it.date)})</span></li>`).join('');
    return `<div class="mb-6"><h3 class="font-semibold mb-2">${escapeHTML(tag)}</h3><ul class="space-y-1">${list}</ul></div>`;
  }).join('');
  $('#indexSection').innerHTML = html || '<div class="text-zinc-500">暂无数据</div>';
}

/* ---------------- 发布中心 ---------------- */
const imagesInput  = $('#images');
const imagePreview = $('#imagePreview');
let chosenImages = [];
imagesInput?.addEventListener('change', async (e)=>{
  const files = Array.from(e.target.files || []).slice(0,3);
  chosenImages = await Promise.all(files.map(file => new Promise((res, rej)=>{
    const r = new FileReader(); r.onload=()=>res(r.result); r.onerror=rej; r.readAsDataURL(file);
  })));
  imagePreview.innerHTML = chosenImages.map(src=>`<img src="${src}" class="w-full aspect-video object-cover rounded-xl" alt="预览">`).join('');
});
function renderSubmitInit(){
  // “我的本地发布”本版本不从后端拉，保持本地简化或可删除此块
}
$('#submitForm')?.addEventListener('submit', async (e)=>{
  e.preventDefault();
  const fd = new FormData(e.currentTarget);
  const payload = {
    title:   (fd.get('title')   ||'').trim(),
    summary: (fd.get('summary') ||'').trim(),
    content: (fd.get('content') ||'').trim(),
    tags:    (fd.get('tags')    ||'').split(',').map(s=>s.trim()).filter(Boolean),
    category:(fd.get('category')||'').trim(),
    images:  chosenImages.slice(0,3),
    author:  '社区成员'
  };
  await apiCreatePost(payload);
  alert('已提交，等待审核。');
  e.currentTarget.reset();
  chosenImages = []; imagePreview.innerHTML = '';
});

/* ---------------- 详情页（评论表单置顶） ---------------- */
async function renderPostPage(id){
  try{
    const post = await apiGetPost(id);
    $('#postBreadcrumb').textContent = post.category ? `#${post.category}` : '';
    $('#postTitle').textContent = post.title || '';
    $('#postMeta').textContent  = `${fmtDate(post.date)} · ${(post.tags||[]).join(', ')} ${post.category? '· #'+post.category: ''} ${post.pinned? '· 置顶':''}`;
    $('#postSummary').textContent = post.summary || '';
    $('#postImages').innerHTML = (post.images||[]).map(src=>`<img src="${src}" class="rounded-xl w-full" alt="图">`).join('');
    $('#postContent').textContent = post.content || '';

    await renderPostComments(id);

    const form = $('#postCommentForm'), hint = $('#pcHint');
    form.onsubmit = async (e)=>{
      e.preventDefault();
      const author  = ($('#pcAuthor')?.value || '').trim();
      const content = ($('#pcContent')?.value || '').trim();
      if(!content){ if(hint) hint.textContent = '请填写评论内容'; return; }
      await apiCreateComment({ postId:id, author: author || '匿名', content });
      if($('#pcAuthor'))  $('#pcAuthor').value = '';
      if($('#pcContent')) $('#pcContent').value = '';
      if(hint) hint.textContent = '已发表';
      await renderPostComments(id);
    };
  }catch(e){
    $('#postSection').innerHTML = `<div class="text-center text-zinc-500 py-20">帖子不存在或已被删除。</div>`;
  }
}
async function renderPostComments(postId){
  const list = await apiListComments(postId);
  $('#postCommentsList').innerHTML = list.length ? list.map(c=>`
    <div class="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3">
      <div class="text-xs text-zinc-500 mb-1">${escapeHTML(c.author||'匿名')} · ${new Date(c.date).toLocaleString()}</div>
      <div>${escapeHTML(c.content||'')}</div>
    </div>
  `).join('') : '<div class="text-zinc-500 text-sm">还没有评论，来占个沙发吧～</div>';
}

/* ---------------- 管理台：帖子 & 评论 ---------------- */
async function renderAdmin(){
  updateAdminUI();
  // 拉取全部帖子（不传 status）
  const { items } = await apiList({ page:1, pageSize:200 });

  const pending = items.filter(x=>x.status!=='approved');
  $('#pendingList').innerHTML = pending.length ? pending.map(adminPostItem).join('') : '<div class="text-zinc-500">暂无待审核</div>';
  $('#adminPosts').innerHTML  = items.length ? items.map(r=>adminPostItem(r,true)).join('') : '<div class="text-zinc-500">暂无帖子</div>';

  // 统计
  const total = items.length;
  const approved = items.filter(x=>x.status==='approved').length;
  const rejected = items.filter(x=>x.status==='rejected').length;
  const waiting  = total - approved - rejected;
  // 统计评论总数（简单版：逐帖拉）
  let commentsTotal = 0;
  for (const p of items) { commentsTotal += (await apiListComments(p.id)).length; }
  const byCat = Object.fromEntries(DEFAULT_TAGS.map(c=>[c, items.filter(x=>x.category===c).length]));
  $('#stats').innerHTML = [
    `总数：${total}`,
    `已通过：${approved}`,
    `待审核：${waiting}`,
    `已驳回：${rejected}`,
    `评论总数：${commentsTotal}`,
    '—— 按分类 ——',
    ...Object.entries(byCat).map(([k,v])=>`${k}: ${v}`)
  ].map(s=>`<li>${s}</li>`).join('');

  bindAdminPostButtons();

  // 评论管理表格
  await renderAdminComments(items);
  bindAdminCommentControls();
}
function adminPostItem(row, showStatus=false){
  const first = (row.images||[])[0];
  const thumb = first ? `<img src="${first}" class="w-full aspect-video object-cover rounded-lg" alt="${escapeHTML(row.title)}">` : '';
  return `<div class="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 flex items-start justify-between gap-3">
    <div style="flex:1 1 auto">
      <div class="font-medium">${escapeHTML(row.title)} ${row.pinned?'<span class="text-xs px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40">置顶</span>':''}</div>
      <div class="text-xs text-zinc-500">${fmtDate(row.date)} · ${(row.tags||[]).map(escapeHTML).join(', ')} ${row.category? '· #'+escapeHTML(row.category): ''}${showStatus? ' · 状态：'+escapeHTML(row.status||'pending'): ''}</div>
      <div class="mt-1 text-sm">${escapeHTML(row.summary||'')}</div>
    </div>
    <div style="width:160px">${thumb}</div>
    <div class="flex flex-col gap-1 items-end" style="min-width:120px">
      <button data-approve="${row.id}" class="text-sm underline">通过</button>
      <button data-reject="${row.id}" class="text-sm underline">驳回</button>
      <button data-pin="${row.id}" class="text-sm underline">${row.pinned?'取消置顶':'置顶'}</button>
      <button data-del="${row.id}" class="text-sm underline text-red-600">删除</button>
    </div>
  </div>`;
}
function bindAdminPostButtons(){
  $$('[data-approve]').forEach(b=> b.addEventListener('click', async ()=>{ await apiPatchPost(b.dataset.approve, {status:'approved'}); renderAdmin(); }));
  $$('[data-reject]').forEach(b=> b.addEventListener('click', async ()=>{ await apiPatchPost(b.dataset.reject, {status:'rejected'}); renderAdmin(); }));
  $$('[data-pin]').forEach(b=> b.addEventListener('click', async ()=>{ const id=b.dataset.pin; const post=await apiGetPost(id); await apiPatchPost(id,{pinned:!post.pinned}); renderAdmin(); }));
  $$('[data-del]').forEach(b=> b.addEventListener('click', async ()=>{ if(confirm('确定删除该帖子吗？')){ await apiDeletePost(b.dataset.del); renderAdmin(); } }));
}

/* ---- 管理台：评论管理 ---- */
async function renderAdminComments(posts){
  const tbody = $('#adminComments'); if(!tbody) return;
  let rows = [];
  for (const p of posts) {
    const cs = await apiListComments(p.id);
    rows.push(...cs.map(c=>({
      postId:p.id, postTitle:p.title, author:c.author||'匿名', date:c.date, content:c.content||'', id:c.id
    })));
  }
  const kw = ($('#adminCommentSearch')?.value || '').trim().toLowerCase();
  if(kw){
    rows = rows.filter(r =>
      (r.postTitle||'').toLowerCase().includes(kw) ||
      (r.author||'').toLowerCase().includes(kw) ||
      (r.content||'').toLowerCase().includes(kw)
    );
  }
  rows.sort((a,b)=> new Date(b.date) - new Date(a.date));
  tbody.innerHTML = rows.length ? rows.map(r=>`
    <tr>
      <td class="py-2 pr-2"><a class="underline" href="#/post/${r.postId}">${escapeHTML(r.postTitle)}</a></td>
      <td class="py-2 pr-2">${escapeHTML(r.author)}</td>
      <td class="py-2 pr-2">${new Date(r.date).toLocaleString()}</td>
      <td class="py-2 pr-2">${escapeHTML(r.content)}</td>
      <td class="py-2"><button class="text-red-600 underline" data-delc="${r.id}">删除</button></td>
    </tr>
  `).join('') : `<tr><td colspan="5" class="py-4 text-zinc-500">暂无评论</td></tr>`;

  $$('[data-delc]').forEach(btn=>{
    btn.addEventListener('click', async ()=>{
      await apiDeleteComment(btn.dataset.delc);
      await renderAdmin(); // 重新拉取
    });
  });
}
function bindAdminCommentControls(){
  $('#adminCommentSearch')?.addEventListener('input', ()=> renderAdmin());
  $('#adminCommentClear') ?.addEventListener('click', ()=>{ const i=$('#adminCommentSearch'); if(i) i.value=''; renderAdmin(); });
}

/* ---------------- 启动 ---------------- */
function init(){
  // 默认展开手机端菜单（如果你想）
  // document.getElementById('mobileMenu')?.classList.remove('hidden');

  // Cmd/Ctrl+K 聚焦搜索
  window.addEventListener('keydown', (e)=>{
    if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='k'){ e.preventDefault(); $('#q')?.focus(); }
  });

  setRoute();
}
init();
