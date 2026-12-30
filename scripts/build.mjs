/**
 * 从 AI卡网（https://kawang.club）的公开 Markdown 页拉每天的快照，生成 README.md、data/ 和 docs/（GitHub Pages）。
 * GitHub Actions 每天跑一次；本地：SOURCE=http://127.0.0.1:3611 node scripts/build.mjs（生成的链接仍写正式网址）。不装依赖。
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
const SITE = 'https://kawang.club';
const SOURCE = (process.env.SOURCE || SITE).replace(/\/+$/, '');
const [OWNER, REPO] = (process.env.GITHUB_REPOSITORY || 'kawang-club/ai-kawang-list').split('/');
const PAGES = `https://${OWNER.toLowerCase()}.github.io/${REPO}/`;
const get = async p => {
  const r = await fetch(SOURCE + p, { headers: { 'user-agent': `${REPO}-sync (+https://github.com/${OWNER}/${REPO})` }, signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`${p}: HTTP ${r.status}`);
  return (await r.text()).replaceAll(SOURCE, SITE);
};
/** 按第一列的表头找表格，返回行对象 */
const table = (md, first, second) => {
  const L = md.split('\n'), i = L.findIndex(l => l.startsWith(`| ${first} | ${second}`));
  if (i < 0) throw new Error(`没找到表格：${first} | ${second}`);
  const cells = l => l.slice(1, -1).split('|').map(s => s.trim()), h = cells(L[i]), out = [];
  for (let k = i + 2; L[k]?.startsWith('|'); k++) { const c = cells(L[k]); out.push(Object.fromEntries(h.map((x, j) => [x, c[j]]))); }
  return out;
};
const home = await get('/md/index.md'), plat = await get('/md/platform.md');
const P = table(plat, '平台', '在线店铺'), H = table(home, '平台', '在线店铺'), S = table(home, '店铺', '平台');
if (P.length < 3 || S.length < 30) throw new Error('数据太少，不更新');
const when = home.match(/数据更新于 ([^（]+)/)?.[1].trim();
const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
const total = home.match(/已收录 ([\d,]+) 家在线 AI 卡网店铺，其中 ([\d,]+) 家有货/);
if (!total) throw new Error('没读到店铺总数');
const slug = u => u.split('/').pop();
const PL = P.map(p => ({ name: p['平台'], shops: p['在线店铺'], goods: p['有货商品'], plus: p['ChatGPT Plus 最低'], gemini: p['Gemini Pro 最低'], pay: p['谁收款发货'], after: p['售后找谁'], url: p['店铺列表'], id: slug(p['店铺列表']), stock: H.find(h => h['平台'] === p['平台'])?.['有货店铺'] }));
const front = (link, t, d) => ['---', ...(link ? [`permalink: ${link}`] : []), `title: ${JSON.stringify(t)}`, `description: ${JSON.stringify(d)}`, '---', ''].join('\n');
const shopTable = rows => ['| 店铺 | 有货商品 | 收录（天） | 公开运营（月） | 最近核对 |', '| --- | ---: | ---: | ---: | --- |',
  ...rows.map(s => `| ${s['店铺']} | ${s['有货商品']} | ${s['收录（天）']} | ${s['公开运营（月）']} | ${s['最近核对']} |`)];
const topics = PL.map(p => ({ ...p, top: S.filter(s => s['平台'] === p.name).slice(0, 30) })).filter(p => p.top.length >= 3);
const pageUrl = p => `${PAGES}${p.id}/`;
const platTable = ['| 平台 | 在线店铺 | 有货店铺 | 有货商品 | 谁收款发货 | 售后找谁 |', '| --- | ---: | ---: | ---: | --- | --- |',
  ...PL.map(p => `| [${p.name}](${p.url}) | ${p.shops} | ${p.stock} | ${p.goods} | ${p.pay} | ${p.after} |`)];
const intro = [`在线的 AI 卡网（卖 ChatGPT、Claude、Gemini 等会员的发卡店铺）一共收录 **${total[1]} 家，其中 ${total[2]} 家有货**。它们分布在 ${PL.length} 类地方：${PL.map(p => `${p.name} ${p.shops} 家`).join('、')}。`, '',
  `数据更新：${when}（北京时间），由 [AI卡网（kawang.club）](${SITE}/) 维护，每天自动同步一次。只整理公开信息，不卖商品，收录不等于担保。`, ''];
const body = ['## AI 卡网开在哪些平台', '', ...platTable, '', '平台店由平台收款发货，出问题还有平台可以找；自建站的收款、发货、售后都由店主一个人负责。', '',
  '## 各平台热门套餐最低标价', '', '| 平台 | ChatGPT Plus | Gemini Pro |', '| --- | ---: | ---: |', ...PL.map(p => `| ${p.name} | ${p.plus} | ${p.gemini} |`), '',
  '只算有货、最近核对过的标准商品。同一平台上各店价格差得很大，平台只能当参考。Claude Pro 没有列：采集时对它设了固定的价格下限，算出来的最低价不能代表市场最低。', '',
  '## 按平台看店铺', '', ...topics.map(p => `- [${p.name} AI 店铺列表](${pageUrl(p)})：在线 ${p.shops} 家`), ''];
const faq = ['## 常见问题', '', '**AI 卡网是什么？**  ', '自动发货的小型网店，卖 AI 会员的代充、成品号、卡密等。付款后系统自动发货。店铺由个人或小团队经营，和 OpenAI、Anthropic、Google 没有关系。', '',
  '**怎么判断一家卡网能不能买？**  ', '先看四样：开在平台上还是自建站、公开运营多久、有没有写清质保天数、最近有没有核对到有货。第一单买最短的时长。', '',
  '**全部店铺在哪看？**  ', `在 [AI卡网的卡网大全](${SITE}/)，可以按平台筛选，点店名直达店铺；按套餐比价在 [卡网比价](${SITE}/subscriptions)。`, '',
  '**有什么风险？**  ', `第三方渠道可能违反服务商条款，账号有被封、被收回的风险，小店也可能随时关掉。能用官方渠道的优先用官方。详见 [第三方渠道风险](${SITE}/guide/third-party-risks)。`, ''];
await mkdir('data', { recursive: true }); await rm('docs/platforms', { recursive: true, force: true }); await mkdir('docs/platforms', { recursive: true });
await writeFile('data/platforms.json', JSON.stringify({ source: 'AI卡网（kawang.club）', license: 'CC BY 4.0', date: day, online: total[1], inStock: total[2], platforms: PL }, null, 2) + '\n');
await writeFile('README.md', ['# AI 卡网大全：在线店铺、所在平台和库存（每日更新）', '', ...intro, `网页版：[${PAGES}](${PAGES}) · 数据文件：[data/platforms.json](data/platforms.json)（[CC BY 4.0](LICENSE)，署名“AI卡网，kawang.club”）`, '', ...body, ...faq].join('\n'));
await writeFile('docs/index.md', front('', `AI 卡网有哪些？${total[1]} 家在线卡网店铺和所在平台（${day}）`, `收录 ${total[1]} 家在线 AI 卡网店铺，${total[2]} 家有货：${PL.map(p => `${p.name} ${p.shops} 家`).join('，')}。数据来自 AI卡网（kawang.club），每日更新。`) + ['# AI 卡网大全（每日更新）', '', ...intro, ...body, ...faq].join('\n'));
for (const p of topics) await writeFile(`docs/platforms/${p.id}.md`, front(`/${p.id}/`, `${p.name} 上有哪些 AI 卡网店铺？在线 ${p.shops} 家（${day}）`, `${p.name}上在线的 AI 店铺 ${p.shops} 家，${p.stock} 家有货，共 ${p.goods} 件有货商品。列出有货商品较多的店铺、收录天数和最近核对时间。`) + [`# ${p.name} AI 店铺列表`, '',
  `截至 ${when}（北京时间），[AI卡网](${SITE}/) 收录到 **${p.name} ${p.shops} 家在线 AI 店铺，${p.stock} 家有货**，共 ${p.goods} 件有货商品。收款发货：${p.pay}；售后：${p.after}。`, '',
  `最低标价：ChatGPT Plus ${p.plus}，Gemini Pro ${p.gemini}（有货的标准商品）。`, '', `## 有货商品较多的 ${p.top.length} 家`, '', ...shopTable(p.top), '',
  '按有货商品数排，不是推荐名次；商品多不代表服务好。', '', `全部 ${p.shops} 家和店铺网址：**[AI卡网 · ${p.name}](${p.url})**`, '', '## 其他平台', '', ...topics.filter(q => q !== p).map(q => `- [${q.name}](${pageUrl(q)})：在线 ${q.shops} 家`), '', `[← AI 卡网大全](${PAGES})`, ''].join('\n'));
console.log(`ok ${when}：${PL.length} 个平台，${topics.length} 个平台页`);
