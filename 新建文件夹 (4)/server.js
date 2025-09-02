import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { nanoid } from 'nanoid';
import pg from 'pg';

const { Pool } = pg;
const app = express();
const port = process.env.PORT || 3000;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // 在 Render/Neon 等托管 PG 上通常需要 SSL
  ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: false } : false
});

// 中间件
app.use(cors());
app.use(express.json({ limit: '10mb' })); // 允许 base64 图片

// 简单的“管理密钥”鉴权（请求头 x-admin-key）
function requireAdmin(req, res, next) {
  const key = req.header('x-admin-key');
  if (!process.env.ADMIN_KEY || key === process.env.ADMIN_KEY) return next();
  return res.status(401).json({ error: 'Unauthorized' });
}

// 启动时建表
async function migrate() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      title   TEXT NOT NULL,
      summary TEXT,
      content TEXT,
      category TEXT,
      tags JSONB DEFAULT '[]',
      images JSONB DEFAULT '[]',
      pinned BOOLEAN DEFAULT FALSE,
      status TEXT DEFAULT 'pending',
      date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      author TEXT
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_posts_status ON posts(status);`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_posts_date ON posts(date DESC);`);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_posts_tags_gin ON posts USING GIN (tags);`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      post_id TEXT REFERENCES posts(id) ON DELETE CASCADE,
      author TEXT,
      content TEXT NOT NULL,
      date TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id, date DESC);`);
}

function rowToPost(r){
  return {
    id: r.id, title: r.title, summary: r.summary, content: r.content,
    category: r.category, tags: r.tags || [], images: r.images || [],
    pinned: r.pinned, status: r.status, date: r.date, author: r.author
  };
}

// 列表（首页/索引）
app.get('/api/posts', async (req, res) => {
  const {
    status, tag, category, q,
    page = '1', pageSize = '12'
  } = req.query;

  const values = [];
  const where = [];

  if (status) { values.push(status); where.push(`status = $${values.length}`); }
  if (category) { values.push(category); where.push(`category = $${values.length}`); }
  if (tag) { values.push(JSON.stringify([tag])); where.push(`tags @> $${values.length}::jsonb`); }
  if (q) {
    values.push(`%${q}%`);
    const idx = values.length;
    where.push(`(
      title ILIKE $${idx} OR summary ILIKE $${idx} OR content ILIKE $${idx}
      OR category ILIKE $${idx} OR tags::text ILIKE $${idx}
    )`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const sizeNum = Math.min(50, Math.max(1, parseInt(pageSize, 10) || 12));
  const offset  = (pageNum - 1) * sizeNum;

  const countSql = `SELECT COUNT(*) FROM posts ${whereSql};`;
  const listSql  = `
    SELECT * FROM posts
    ${whereSql}
    ORDER BY pinned DESC, date DESC
    LIMIT ${sizeNum} OFFSET ${offset};
  `;

  const client = await pool.connect();
  try {
    const total = Number((await client.query(countSql, values)).rows[0].count);
    const items = (await client.query(listSql, values)).rows.map(rowToPost);
    res.json({ items, total, page: pageNum, pages: Math.ceil(total/sizeNum) });
  } finally {
    client.release();
  }
});

// 发帖（默认 pending）
app.post('/api/posts', async (req, res) => {
  const {
    title, summary, content,
    category, tags = [], images = [],
    author = '社区成员'
  } = req.body || {};
  if(!title) return res.status(400).json({ error: 'title required' });

  const id = 'post-' + nanoid(10);
  const date = new Date().toISOString();

  await pool.query(
    `INSERT INTO posts (id,title,summary,content,category,tags,images,pinned,status,date,author)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [id, title, summary||'', content||'', category||'', JSON.stringify(tags), JSON.stringify(images),
     false, 'pending', date, author]
  );
  res.json({ id, status: 'pending' });
});

// 帖子详情
app.get('/api/posts/:id', async (req, res) => {
  const { id } = req.params;
  const r = await pool.query(`SELECT * FROM posts WHERE id=$1`, [id]);
  if(!r.rowCount) return res.status(404).json({ error: 'not found' });
  res.json(rowToPost(r.rows[0]));
});

// 审核/置顶（Admin）
app.patch('/api/posts/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  const { status, pinned } = req.body || {};

  const sets = [];
  const values = [];
  if (typeof status === 'string') { values.push(status); sets.push(`status=$${values.length}`); }
  if (typeof pinned === 'boolean'){ values.push(pinned); sets.push(`pinned=$${values.length}`); }

  if (!sets.length) return res.json({ ok: true });

  values.push(id);
  const sql = `UPDATE posts SET ${sets.join(', ')} WHERE id=$${values.length} RETURNING *;`;
  const r = await pool.query(sql, values);
  if(!r.rowCount) return res.status(404).json({ error: 'not found' });
  res.json(rowToPost(r.rows[0]));
});

// 删除帖子（Admin）— 会级联删评论
app.delete('/api/posts/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  await pool.query(`DELETE FROM posts WHERE id=$1`, [id]);
  res.json({ ok: true });
});

// 发表评论
app.post('/api/comments', async (req, res) => {
  const { postId, author='匿名', content } = req.body || {};
  if(!postId || !content) return res.status(400).json({ error: 'postId & content required' });
  // 确保帖子存在
  const p = await pool.query(`SELECT 1 FROM posts WHERE id=$1`, [postId]);
  if(!p.rowCount) return res.status(404).json({ error: 'post not found' });

  const id = 'cmt-' + nanoid(10);
  await pool.query(
    `INSERT INTO comments (id, post_id, author, content) VALUES ($1,$2,$3,$4)`,
    [id, postId, author, content]
  );
  res.json({ id });
});

// 评论列表
app.get('/api/comments', async (req, res) => {
  const { postId } = req.query;
  if(!postId) return res.status(400).json({ error: 'postId required' });
  const r = await pool.query(
    `SELECT * FROM comments WHERE post_id=$1 ORDER BY date DESC`,
    [postId]
  );
  res.json(r.rows.map(c => ({
    id: c.id, postId: c.post_id, author: c.author, content: c.content, date: c.date
  })));
});

// 删除评论（Admin）
app.delete('/api/comments/:id', requireAdmin, async (req, res) => {
  const { id } = req.params;
  await pool.query(`DELETE FROM comments WHERE id=$1`, [id]);
  res.json({ ok: true });
});

// 健康检查
app.get('/health', (_req, res)=> res.json({ ok: true }));

// 启动
migrate().then(() => {
  app.listen(port, () => console.log(`API ready on :${port}`));
}).catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
