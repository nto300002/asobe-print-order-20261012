'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { financialRows, isDueSoon, perSheetCostYen, profitYen, progress, requiredUnitPriceYen, sheetsPerHour, totalQuantity } from '../lib/domain.mjs';
import { assistanceDuration, completedForOrder, filterOrders, sessionDuration } from '../lib/actions.mjs';
import { EstimateDetail, EstimateSettings } from './estimate-ui.jsx';
import { calculateActualHourly } from '../lib/estimate.mjs';

const yen = (value) => {
  const amount = Math.trunc(Number(value || 0));
  return `${amount < 0 ? '-' : ''}¥${Math.abs(amount).toLocaleString('ja-JP')}`;
};
const uid = () => crypto.randomUUID();
const blankItem = () => ({ id: uid(), modelNumber: '', colorName: '', colorCode: '', size: '', quantity: 1, inkColor: '', printColorCount: 1, material: '', saleUnitYen: 0, costUnitYen: 0 });
const prettyTime = (ms) => {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds % 3600 / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};
const asDate = (value) => value ? new Date(value).toLocaleDateString('ja-JP') : '—';

export default function Dashboard() {
  const path = usePathname() || '/';
  const router = useRouter();
  const [snapshot, setSnapshot] = useState(null);
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState('');
  const [clock, setClock] = useState(Date.now());
  const [loading, setLoading] = useState(true);

  async function reload() {
    try {
      const response = await fetch('/api/state', { cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || '読み込みに失敗しました');
      setSnapshot(body);
      setLoading(false);
    } catch (error) {
      setNotice(error.message);
      setLoading(false);
    }
  }
  useEffect(() => { reload(); }, []);
  useEffect(() => {
    const tick = setInterval(() => setClock(Date.now()), 1000);
    const onFocus = () => reload();
    window.addEventListener('focus', onFocus);
    return () => { clearInterval(tick); window.removeEventListener('focus', onFocus); };
  }, []);

  async function send(action, options = {}) {
    if (!snapshot) return false;
    try {
      const response = await fetch('/api/state', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: snapshot.revision, action }),
      });
      const body = await response.json();
      if (!response.ok) {
        if (body.code === 'CONFLICT') {
          setSnapshot({ revision: body.revision, state: body.state });
          setNotice(body.error);
        } else if (body.error?.includes('総枚数を超えています')) {
          setModal({ type: 'overflow', orderId: action.orderId || snapshot.state.sessions.find((s) => s.id === action.sessionId)?.orderId });
        } else setNotice(body.error || '保存に失敗しました');
        return false;
      }
      setSnapshot(body);
      if (options.notice) setNotice(options.notice);
      return true;
    } catch {
      setNotice('通信に失敗しました。もう一度お試しください');
      return false;
    }
  }

  const state = snapshot?.state;
  const openOrders = state?.orders.filter((order) => !order.deletedAt) || [];
  const active = state?.sessions.filter((session) => session.status !== 'completed') || [];
  const idMatch = path.match(/^\/orders\/([^/]+)(?:\/(edit))?$/);
  const order = idMatch && idMatch[1] !== 'new' ? state?.orders.find((entry) => entry.id === idMatch[1] && !entry.deletedAt) : null;
  const section = path === '/' ? 'home' : path === '/orders' ? 'orders' : path === '/orders/new' ? 'new' : path === '/records' ? 'records' : path === '/cost-sets' ? 'sets' : path === '/estimate-settings' ? 'estimate-settings' : idMatch?.[2] ? 'edit' : idMatch ? 'detail' : 'home';

  return (
    <div className="shell">
      <header className="topbar">
        <button className="brand" onClick={() => router.push('/')}><span className="brand-icon">P</span><span>PRINT <small>ORDER DESK</small></span></button>
        <nav aria-label="メインナビゲーション">
          {[['/', 'ホーム'], ['/orders', 'オーダー'], ['/records', '制作実績'], ['/cost-sets', '素材(定型入力)セット'], ['/estimate-settings', '見積設定']].map(([href, label]) =>
            <button key={href} className={path === href ? 'nav-link active' : 'nav-link'} onClick={() => router.push(href)}>{label}</button>)}
        </nav>
        <button className="button primary new-top" onClick={() => router.push('/orders/new')}>＋ 新規オーダー</button>
      </header>
      {active.length > 0 && <div className="active-bar"><strong>進行中の作業</strong>{active.map((session) => {
        const linked = state.orders.find((entry) => entry.id === session.orderId);
        return <button key={session.id} className="timer-chip" onClick={() => router.push(`/orders/${session.orderId}`)}>
          <span className={session.status === 'running' ? 'live-dot' : 'pause-dot'} />{linked?.customerName || '削除済みオーダー'} <b>{prettyTime(sessionDuration(session, clock))}</b><small>{session.status === 'paused' ? '停止中' : '作業中'}</small>
        </button>;
      })}</div>}
      <main className="page">
        {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice('')}>閉じる</button></div>}
        {loading ? <div className="loading">読み込み中…</div> : !state ? <div className="empty">データに接続できませんでした。<button className="button" onClick={reload}>再読み込み</button></div> :
          section === 'home' ? <Home state={state} orders={openOrders} onNavigate={router.push} onWork={(id) => setModal({ type: 'start', orderId: id })} onDelete={(id) => setModal({ type: 'delete', orderId: id })} /> :
          section === 'orders' ? <Orders state={state} onNavigate={router.push} onWork={(id) => setModal({ type: 'start', orderId: id })} onDelete={(id) => setModal({ type: 'delete', orderId: id })} /> :
          section === 'new' || section === 'edit' ? <OrderForm key={order?.id || 'new'} order={section === 'edit' ? order : null} onCancel={() => router.push(order ? `/orders/${order.id}` : '/orders')} onSave={async (value) => {
            const newId = value.id || uid();
            const ok = await send({ type: order ? 'order.update' : 'order.create', orderId: order?.id, order: { ...value, id: newId } }, { notice: 'オーダーを保存しました' });
            if (ok) router.push(`/orders/${newId}`);
          }} /> :
          section === 'detail' && order ? <EstimateDetail key={order.id} order={order} state={state} onNavigate={router.push} onSend={send} onModal={setModal} clock={clock} /> :
          section === 'estimate-settings' ? <EstimateSettings state={state} onSend={send} /> :
          section === 'records' ? <Records state={state} onSend={send} onModal={setModal} /> :
          section === 'sets' ? <CostSets state={state} onSend={send} /> :
          <div className="empty">オーダーが見つかりません。<button className="button" onClick={() => router.push('/orders')}>一覧へ戻る</button></div>}
      </main>
      <footer>PRINT ORDER DESK <span>制作の流れを、ひとつの場所に。</span></footer>
      {modal && state && <Modal onClose={() => setModal(null)}>
        {modal.type === 'start' && <StartWork order={state.orders.find((entry) => entry.id === modal.orderId)} activeCount={active.length} onClose={() => setModal(null)} onStart={async (people) => {
          const ok = await send({ type: 'session.start', id: uid(), orderId: modal.orderId, people });
          if (ok) setModal(null);
        }} />}
        {modal.type === 'work' && <WorkDetail session={state.sessions.find((entry) => entry.id === modal.sessionId)} order={state.orders.find((entry) => entry.id === state.sessions.find((s) => s.id === modal.sessionId)?.orderId)} clock={clock} onSend={send} onClose={() => setModal(null)} />}
        {modal.type === 'overflow' && <div><p className="eyebrow">進捗を確認</p><h2>総枚数を超えています、修正しますか？</h2><p className="muted">この変更は保存されていません。品目の枚数を修正してから操作をやり直してください。</p><div className="modal-actions"><button className="button" onClick={() => setModal(null)}>戻る</button><button className="button primary" onClick={() => { setModal(null); router.push(`/orders/${modal.orderId}/edit`); }}>総枚数を修正</button></div></div>}
        {modal.type === 'delete' && <div>
          <p className="eyebrow">オーダーの削除</p>
          <h2>「{state.orders.find((entry) => entry.id === modal.orderId)?.customerName}」を削除しますか？</h2>
          <p className="muted">オーダーを一覧から除外します。関連する作業記録は {state.sessions.filter((entry) => entry.orderId === modal.orderId).length} 件あります。</p>
          <label className={`checkbox delete-history-choice${modal.deleteHistory ? ' selected' : ''}`}>
            <input type="checkbox" checked={Boolean(modal.deleteHistory)} onChange={(e) => setModal((current) => ({ ...current, deleteHistory: e.target.checked }))} />
            <span>関連する制作履歴も削除する</span>
          </label>
          <p className="muted" role="status">{modal.deleteHistory ? '選択中：このオーダーの制作履歴と進行中・停止中の作業も削除します。' : '制作履歴と進行中・停止中の作業は残します。'}</p>
          <div className="modal-actions"><button className="button" onClick={() => setModal(null)}>キャンセル</button><button className="button danger" onClick={async () => { if (await send({ type: 'order.delete', orderId: modal.orderId, deleteHistory: Boolean(modal.deleteHistory) }, { notice: 'オーダーを削除しました' })) { setModal(null); if (section === 'detail') router.push('/orders'); } }}>{modal.deleteHistory ? 'オーダーと制作履歴を削除する' : 'オーダーを削除する'}</button></div>
        </div>}
        {modal.type === 'record' && <RecordEditor session={state.sessions.find((entry) => entry.id === modal.sessionId)} onClose={() => setModal(null)} onSave={async (values) => { if (await send({ type: 'session.update', sessionId: modal.sessionId, ...values }, { notice: '制作実績を更新しました' })) setModal(null); }} />}
        {modal.type === 'deleteRecord' && <div>
          <p className="eyebrow">制作実績の削除</p>
          <h2>この制作履歴を削除しますか？</h2>
          <p className="muted">{state.orders.find((entry) => entry.id === state.sessions.find((session) => session.id === modal.sessionId)?.orderId)?.customerName || '削除済みオーダー'} · {asDate(state.sessions.find((entry) => entry.id === modal.sessionId)?.completedAt)} · {state.sessions.find((entry) => entry.id === modal.sessionId)?.completedQuantity} 枚</p>
          <p className="muted">この記録を削除すると、オーダーの進捗と制作実績の集計を更新します。</p>
          <div className="modal-actions"><button className="button" onClick={() => setModal(null)}>キャンセル</button><button className="button danger" onClick={async () => { if (await send({ type: 'session.delete', sessionId: modal.sessionId }, { notice: '制作履歴を削除しました' })) setModal(null); }}>削除する</button></div>
        </div>}
        {modal.type === 'applySet' && <div><p className="eyebrow">素材(定型入力)セットの適用</p><h2>このオーダーに適用しますか？</h2><p className="muted">選択したオーダーの原価行だけを更新します。他のオーダーは変更しません。</p><div className="compare-lines">{state.costSets.find((entry) => entry.id === modal.setId)?.lines.map((line) => <div key={line.id}><span>{line.name}</span><strong>{yen(line.amountYen)}</strong></div>)}</div><div className="modal-actions"><button className="button" onClick={() => setModal(null)}>キャンセル</button><button className="button primary" onClick={async () => { if (await send({ type: 'costSet.apply', orderId: modal.orderId, setId: modal.setId }, { notice: '素材(定型入力)セットを適用しました' })) setModal(null); }}>このオーダーに適用</button></div></div>}
      </Modal>}
    </div>
  );
}

function Home({ state, orders, onNavigate, onWork, onDelete }) {
  const counts = { todo: 0, doing: 0, done: 0, soon: 0 };
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });
  orders.forEach((order) => {
    const total = totalQuantity(order.items), done = completedForOrder(state, order.id);
    counts[done === 0 ? 'todo' : done === total ? 'done' : 'doing']++;
    if (done < total && isDueSoon(order.dueDate, today)) counts.soon++;
  });
  const recent = filterOrders(state, { sort: 'due-asc' }).slice(0, 5);
  return <><div className="hero"><div><p className="eyebrow">PRODUCTION OVERVIEW</p><h1>今日の制作を、<br/>見渡せる場所に。</h1><p>オーダー、進捗、作業時間をひとつの画面で。</p><button className="button primary large" onClick={() => onNavigate('/orders/new')}>＋ 新規オーダーを登録</button></div><div className="hero-graphic"><span>ORDER</span><b>{String(orders.length).padStart(2, '0')}</b><i>ACTIVE PRODUCTION</i></div></div>
    <div className="stats"><Stat value={orders.length} label="すべてのオーダー" /><Stat value={counts.todo} label="未着手" /><Stat value={counts.doing} label="制作中" /><Stat value={counts.done} label="完了" /><Stat value={counts.soon} label="納期7日以内" /></div>
    <section className="panel"><div className="section-head"><div><p className="eyebrow">UPCOMING</p><h2>オーダーの状況</h2></div><button className="text-link" onClick={() => onNavigate('/orders')}>一覧を見る →</button></div>{recent.length ? <OrderTable orders={recent} state={state} onNavigate={onNavigate} onWork={onWork} onDelete={onDelete} compact /> : <Empty message="まだオーダーがありません。最初のオーダーを登録してください。" />}</section>
    <div className="quick-links"><button onClick={() => onNavigate('/records')}>制作実績を見る <span>↗</span></button><button onClick={() => onNavigate('/cost-sets')}>素材(定型入力)セットを管理 <span>↗</span></button></div></>;
}

function Stat({ value, label }) { return <div className="stat"><strong>{value}</strong><span>{label}</span></div>; }
function Empty({ message }) { return <p className="empty">{message}</p>; }

function Orders({ state, onNavigate, onWork, onDelete }) {
  const [query, setQuery] = useState(''), [status, setStatus] = useState('all'), [sort, setSort] = useState('due-asc');
  const orders = useMemo(() => filterOrders(state, { query, status, sort }), [state, query, status, sort]);
  return <><PageHeading eyebrow="ORDERS" title="オーダー一覧" description="納期と進捗を確認し、必要な作業へすぐに進めます。" action={<button className="button primary" onClick={() => onNavigate('/orders/new')}>＋ 新規オーダー</button>} />
    <div className="filters"><input aria-label="顧客名・内容を検索" placeholder="顧客名・内容を検索" value={query} onChange={(event) => setQuery(event.target.value)} /><select aria-label="進捗で絞り込み" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">すべての進捗</option><option value="todo">未着手</option><option value="doing">制作中</option><option value="done">完了</option></select><select aria-label="並べ替え" value={sort} onChange={(event) => setSort(event.target.value)}><option value="due-asc">納期が近い順</option><option value="due-desc">納期が遠い順</option><option value="updated">更新が新しい順</option></select><span>{orders.length} 件</span></div>
    <section className="panel">{orders.length ? <OrderTable orders={orders} state={state} onNavigate={onNavigate} onWork={onWork} onDelete={onDelete} /> : <Empty message="条件に合うオーダーがありません。" />}</section></>;
}

function OrderTable({ orders, state, onNavigate, onWork, onDelete, compact }) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>顧客名</th><th>内容</th><th>プリント方法</th><th>納期</th>{!compact && <th>引き渡し日</th>}<th>進捗</th><th>操作</th></tr></thead><tbody>{orders.map((order) => {
    const info = progress(totalQuantity(order.items), completedForOrder(state, order.id));
    return <tr key={order.id}><td><button className="row-link" onClick={() => onNavigate(`/orders/${order.id}`)}>{order.customerName}</button></td><td>{order.content || '—'}</td><td>{order.printMethod || '—'}</td><td>{order.dueDate || '—'}</td>{!compact && <td>{order.handoffDate || '—'}</td>}<td><span className={`status ${info.state === '完了' ? 'done' : info.state === '制作中' ? 'doing' : ''}`}>{info.state}</span><small className="progress-count">{info.text}</small></td><td><div className="row-actions"><button onClick={() => onNavigate(`/orders/${order.id}`)}>詳細</button><button onClick={() => onWork(order.id)}>作業をする</button><button className="delete-action" aria-label={`${order.customerName}を削除`} onClick={() => onDelete(order.id)}>削除</button></div></td></tr>;
  })}</tbody></table></div>;
}

function PageHeading({ eyebrow, title, description, action }) { return <div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>; }

function OrderForm({ order, onCancel, onSave }) {
  const [form, setForm] = useState(() => order ? structuredClone(order) : { customerName: '', content: '', printMethod: '', dueDate: '', handoffDate: '', items: [blankItem()], costLines: [] });
  const setField = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const setItem = (index, key, value) => setForm((current) => ({ ...current, items: current.items.map((item, i) => i === index ? { ...item, [key]: value } : item) }));
  const save = (event) => {
    event.preventDefault();
    onSave(form);
  };
  return <><PageHeading eyebrow={order ? 'EDIT ORDER' : 'NEW ORDER'} title={order ? 'オーダーを編集' : '新規オーダー'} description="基本情報と品目を入力してください。" />
    <form onSubmit={save}><section className="panel form-panel"><h2>基本情報</h2><div className="form-grid"><Field label="顧客名 *"><input required value={form.customerName} onChange={(e) => setField('customerName', e.target.value)} /></Field><Field label="内容"><input value={form.content} onChange={(e) => setField('content', e.target.value)} placeholder="例: Tシャツ" /></Field><Field label="プリント方法"><input value={form.printMethod} onChange={(e) => setField('printMethod', e.target.value)} /></Field><Field label="納期"><input type="date" value={form.dueDate} onChange={(e) => setField('dueDate', e.target.value)} /></Field><Field label="引き渡し日"><input type="date" value={form.handoffDate} onChange={(e) => setField('handoffDate', e.target.value)} /></Field></div></section>
    <section className="panel form-panel"><div className="section-head"><h2>品目</h2><button type="button" className="button" onClick={() => setField('items', [...form.items, blankItem()])}>＋ 品目を追加</button></div>
      {form.items.map((item, index) => <div className="item-card" key={item.id}>
        <div className="item-title"><strong>品目 {index + 1}</strong>{form.items.length > 1 && <button type="button" onClick={() => setField('items', form.items.filter((_, i) => i !== index))}>削除</button>}</div>
        <div className="form-grid">
          <Field label="品番"><input value={item.modelNumber || ''} onChange={(e) => setItem(index, 'modelNumber', e.target.value)} /></Field>
          <Field label="カラー名"><input value={item.colorName || ''} onChange={(e) => setItem(index, 'colorName', e.target.value)} /></Field>
          <Field label="カラー型番"><input value={item.colorCode || ''} onChange={(e) => setItem(index, 'colorCode', e.target.value)} /></Field>
          <Field label="インクカラー"><input value={item.inkColor || ''} onChange={(e) => setItem(index, 'inkColor', e.target.value)} /></Field>
          <Field label="サイズ"><input value={item.size || ''} onChange={(e) => setItem(index, 'size', e.target.value)} /></Field>
          <Field label="数量 *"><input type="number" min="0" required value={item.quantity} onChange={(e) => setItem(index, 'quantity', e.target.value)} /></Field>
          <Field label="プリント色数"><input type="number" min="1" value={item.printColorCount || 1} onChange={(e) => setItem(index, 'printColorCount', e.target.value)} /></Field>
          <Field label="素材区分"><input value={item.material || ''} onChange={(e) => setItem(index, 'material', e.target.value)} /></Field>
        </div>
      </div>)}
      <p className="muted">販売価格と原価は、保存後にオーダー詳細の見積計算で設定します。</p>
      <div className="form-total">総枚数 <strong>{form.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0)} 枚</strong></div>
    </section>
    <div className="form-actions"><button type="button" className="button" onClick={onCancel}>キャンセル</button><button className="button primary" type="submit">保存する</button></div></form></>;
}
function Field({ label, children }) { return <label className="field"><span>{label}</span>{children}</label>; }

function Detail({ order, state, onNavigate, onSend, onModal }) {
  const [doneValue, setDoneValue] = useState(() => completedForOrder(state, order.id));
  useEffect(() => { setDoneValue(completedForOrder(state, order.id)); }, [order.updatedAt, state.sessions.length]);
  const total = totalQuantity(order.items);
  const done = completedForOrder(state, order.id);
  const info = progress(total, done);
  const rows = financialRows(order.items, order.costLines || []);
  const saleTotal = rows.reduce((sum, row) => sum + row.saleYen, 0);
  const costTotal = rows.reduce((sum, row) => sum + row.costYen, 0);
  const group = new Map();
  rows.forEach((row) => group.set(row.material, (group.get(row.material) || 0) + row.profitYen));
  const recentSessions = state.sessions.filter((session) => session.orderId === order.id && session.status === 'completed').slice(-3).reverse();
  return <><div className="breadcrumbs"><button onClick={() => onNavigate('/orders')}>オーダー一覧</button><span>／</span><span>{order.customerName}</span></div>
    <PageHeading eyebrow={`ORDER  /  ${order.id.slice(0, 8).toUpperCase()}`} title={order.customerName} description={order.content || 'プリントオーダー'} action={<div className="heading-actions"><button className="button" onClick={() => onNavigate(`/orders/${order.id}/edit`)}>編集</button><button className="button primary" onClick={() => onModal({ type: 'start', orderId: order.id })}>＋ 作業をする</button></div>} />
    <div className="detail-stats"><div><span>納期</span><strong>{order.dueDate || '未設定'}</strong></div><div><span>引き渡し日</span><strong>{order.handoffDate || '未設定'}</strong></div><div><span>進捗</span><strong>{info.text}</strong><small>{info.state}</small></div></div>
    <div className="detail-layout"><div className="detail-main">
      <section className="panel"><div className="section-head"><div><p className="eyebrow">PROFIT SHEET</p><h2>品目・素材別の利益</h2></div><div className="heading-actions"><span className="subtle">販売単価 − 原価単価 = 1枚あたり利益</span>{state.costSets.length > 0 && <select aria-label="素材(定型入力)セットを適用" defaultValue="" onChange={(e) => { if (e.target.value) onModal({ type: 'applySet', orderId: order.id, setId: e.target.value }); e.target.value = ''; }}><option value="">素材セットを適用</option>{state.costSets.map((set) => <option key={set.id} value={set.id}>{set.name}</option>)}</select>}</div></div>
        <div className="table-scroll"><table className="data-table profit-table"><thead><tr><th>品番・カラー</th><th>インク・サイズ</th><th>数量</th><th>販売単価</th><th>原価単価</th><th>利益 / 枚</th><th>原価合計</th><th>利益合計</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}>
          <td><strong>{row.label}</strong><small className="cell-sub">{row.kind === 'item' ? [row.colorName, row.colorCode, row.material].filter(Boolean).join(' · ') || '—' : row.material}</small></td>
          <td>{row.kind === 'item' ? <>{row.inkColor || '—'}<small className="cell-sub">サイズ {row.size || '—'}</small></> : '追加原価'}</td>
          <td>{row.quantity == null ? '—' : `${row.quantity} 枚`}</td>
          <td>{row.saleUnitYen == null ? '—' : yen(row.saleUnitYen)}</td>
          <td>{row.costUnitYen == null ? '—' : yen(row.costUnitYen)}</td>
          <td><strong>{row.unitProfitYen == null ? '—' : yen(row.unitProfitYen)}</strong></td>
          <td>{yen(row.costYen)}</td>
          <td><strong>{yen(row.profitYen)}</strong></td>
        </tr>)}</tbody><tfoot><tr><th colSpan="6">{order.costLines?.length ? '合計（追加原価を含む）' : '合計'}</th><th>{yen(costTotal)}</th><th>{yen(profitYen(saleTotal, costTotal))}</th></tr></tfoot></table></div></section>
      <section className="panel"><div className="section-head"><div><p className="eyebrow">PERFORMANCE</p><h2>このオーダーの制作実績</h2></div><button className="text-link" onClick={() => onNavigate(`/records?order=${order.id}`)}>すべて見る →</button></div>{recentSessions.length ? <div className="mini-records">{recentSessions.map((session) => <div key={session.id}><span>{asDate(session.completedAt)}</span><b>{session.completedQuantity} 枚</b><span>{(sessionDuration(session) / 3_600_000).toFixed(1)} h</span></div>)}</div> : <Empty message="制作実績はまだありません。" />}</section>
    </div><aside className="detail-aside"><section className="panel summary-panel"><p className="eyebrow">PROFIT SUMMARY</p><h2>金額のまとめ</h2><div className="summary-row"><span>販売額 合計</span><b>{yen(saleTotal)}</b></div><div className="summary-row"><span>仕入れ原価</span><b>{yen(costTotal)}</b></div><div className="summary-row total"><span>全体利益</span><b>{yen(profitYen(saleTotal, costTotal))}</b></div><div className="summary-row"><span>1枚あたり原価</span><b>{yen(perSheetCostYen(costTotal, total))}</b></div><p className="summary-note">素材別の利益</p>{[...group].map(([name, amount]) => <div className="summary-row" key={name}><span>{name}</span><b>{yen(amount)}</b></div>)}</section>
      <section className="panel aside-panel"><p className="eyebrow">PROGRESS</p><h2>進捗を修正</h2><p className="muted">作業記録を残したまま、表示する完了枚数を調整します。</p><div className="inline-input"><input type="number" min="0" max={total} value={doneValue} onChange={(e) => setDoneValue(e.target.value)} /><span>/ {total} 枚</span></div><button className="button full" onClick={() => onSend({ type: 'order.progress', orderId: order.id, completed: doneValue }, { notice: '進捗を更新しました' })}>進捗を保存</button></section>
      <button className="delete-link" onClick={() => onModal({ type: 'delete', orderId: order.id })}>このオーダーを削除</button></aside></div></>;
}

function Records({ state, onModal }) {
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const [selected, setSelected] = useState(params.get('order') || '');
  const orders = state.orders.filter((order) => !order.deletedAt);
  const sessions = state.sessions.filter((session) => session.status === 'completed' && (!selected || session.orderId === selected)).sort((a, b) => b.completedAt - a.completedAt);
  const sumSheets = sessions.reduce((sum, session) => sum + session.completedQuantity, 0);
  const sumMs = sessions.reduce((sum, session) => sum + sessionDuration(session), 0);
  const selectedOrder = orders.find((entry) => entry.id === selected);
  const unknownAssistance = sessions.some((session) => session.staffHelp && !session.assistanceSegments?.length);
  const phaseWork = selectedOrder?.estimate ? ['adjustmentMinutes', 'printMinutes', 'pressMinutes']
    .filter((key) => selectedOrder.estimate.input[key] != null && selectedOrder.estimate.input[key] !== '')
    .map((key) => ({ minutes: Number(selectedOrder.estimate.input[key]), staffCount: Number(selectedOrder.estimate.settings.workers) })) : [];
  const actual = selectedOrder?.estimate && !unknownAssistance ? calculateActualHourly({
    grossProfitYen: selectedOrder.estimate.result.grossProfit,
    work: [...sessions.map((session) => ({ minutes: sessionDuration(session) / 60000, staffCount: session.people })), ...phaseWork],
    assistance: sessions.flatMap((session) => (session.assistanceSegments || []).map((segment) => ({ minutes: ((segment.endedAt ?? Date.now()) - segment.startedAt) / 60000, people: segment.people }))),
    targetHourlyYen: selectedOrder.estimate.settings.targetHourlyYen,
  }) : null;
  return <><PageHeading eyebrow="WORK LOG" title="制作実績" description="オーダーごとの作業を確認し、必要に応じて記録を修正します。" />
    <div className="filters"><select aria-label="オーダーで絞り込み" value={selected} onChange={(e) => setSelected(e.target.value)}><option value="">すべてのオーダー</option>{orders.map((order) => <option key={order.id} value={order.id}>{order.customerName} · {order.content}</option>)}</select><span>{sessions.length} 件の記録</span></div>
    {selectedOrder?.estimate && <section className="panel"><p className="eyebrow">HOURLY PERFORMANCE</p><h2>目標時給との比較</h2>{unknownAssistance ? <p className="muted">旧記録の職員補助時間が不明です。時給を算出できません。</p> : <><p className="muted">見積粗利を実績人時で割った参考値です。実際の材料費・請求額の変更は含みません。</p><div className="record-summary"><div><small>作業スタッフ人時</small><b>{actual.staffHours.toFixed(2)} 人時</b></div><div><small>職員補助人時</small><b>{actual.assistanceHours.toFixed(2)} 人時</b></div><div><small>合計人時</small><b>{actual.personHours.toFixed(2)} 人時</b></div><div><small>1人1時間あたり粗利</small><b>{actual.hourlyYen == null ? '—' : yen(actual.hourlyYen)}</b></div><div><small>目標時給</small><b>{yen(selectedOrder.estimate.settings.targetHourlyYen)}</b></div><div><small>判定</small><b>{actual.met == null ? '未算出' : actual.met ? '達成' : '未達'}</b></div></div></>}</section>}
    <div className="record-summary"><div><small>印刷枚数</small><b>{sumSheets} 枚</b></div><div><small>作業時間</small><b>{(sumMs / 3_600_000).toFixed(1)} h</b></div><div><small>1時間あたり</small><b>{sheetsPerHour(sumSheets, sumMs) ?? '—'} 枚</b></div></div>
    <section className="panel"><div className="table-scroll"><table className="data-table"><thead><tr><th>日付</th><th>案件名</th><th>印刷枚数</th><th>作業時間(h)</th><th>作業スタッフ</th><th>職員補助</th><th>1時間あたり枚数</th><th>メモ</th><th>操作</th></tr></thead><tbody>{sessions.map((session) => {
      const order = state.orders.find((entry) => entry.id === session.orderId);
      const ms = sessionDuration(session);
      return <tr key={session.id}><td>{asDate(session.completedAt)}</td><td>{order?.customerName || '削除済みオーダー'}</td><td>{session.completedQuantity}</td><td>{(ms / 3_600_000).toFixed(1)}</td><td>{session.people} 人</td><td>{session.assistanceSegments?.length ? `${(assistanceDuration(session) / 60000).toFixed(1)}分` : session.staffHelp ? '時間未記録' : 'なし'}</td><td><strong>{sheetsPerHour(session.completedQuantity, ms) ?? '—'}</strong></td><td>{session.memo || '—'}</td><td><div className="row-actions"><button onClick={() => onModal({ type: 'record', sessionId: session.id })}>修正</button><button className="delete-action" aria-label={`${order?.customerName || '削除済みオーダー'}の制作履歴を削除`} onClick={() => onModal({ type: 'deleteRecord', sessionId: session.id })}>削除</button></div></td></tr>;
    })}</tbody></table>{sessions.length === 0 && <Empty message="制作実績はまだありません。" />}</div></section></>;
}

function CostSets({ state, onSend }) {
  const [draft, setDraft] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const start = (set) => setDraft(set ? structuredClone(set) : { id: uid(), name: '', lines: [{ id: uid(), name: '', amountYen: 0, memo: '' }] });
  return <><PageHeading eyebrow="MATERIAL PRESETS" title="素材(定型入力)セット" description="版・インクなど、よく使う素材と金額の組み合わせを登録します。" action={<button className="button primary" onClick={() => start(null)}>＋ セットを追加</button>} />
    <div className="set-grid">{state.costSets.map((set) => <div className="panel set-card" key={set.id}><div className="section-head"><h2>{set.name}</h2><div className="row-actions"><button onClick={() => start(set)}>編集</button><button className="delete-action" aria-label={`${set.name}を削除`} onClick={() => setDeleting(set)}>削除</button></div></div>{set.lines.map((line) => <div className="summary-row" key={line.id}><span>{line.name}<small className="cell-sub">{line.memo}</small></span><b>{yen(line.amountYen)}</b></div>)}<div className="summary-row total"><span>合計</span><b>{yen(set.lines.reduce((sum, line) => sum + Number(line.amountYen), 0))}</b></div></div>)}{state.costSets.length === 0 && <Empty message="素材(定型入力)セットはまだありません。" />}</div>
    {draft && <Modal onClose={() => setDraft(null)}><p className="eyebrow">MATERIAL PRESET</p><h2>素材(定型入力)セットを編集</h2><Field label="セット名"><input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="例: 標準シルク" /></Field><div className="set-lines"><div className="cost-head"><span>名目</span><span>金額（円）</span></div>{draft.lines.map((line, index) => <div className="set-line" key={line.id}><input aria-label="名目" value={line.name} onChange={(e) => setDraft({ ...draft, lines: draft.lines.map((item, i) => i === index ? { ...item, name: e.target.value } : item) })} /><input aria-label="金額" type="number" min="0" value={line.amountYen} onChange={(e) => setDraft({ ...draft, lines: draft.lines.map((item, i) => i === index ? { ...item, amountYen: e.target.value } : item) })} /><input aria-label="メモ" placeholder="メモ" value={line.memo || ''} onChange={(e) => setDraft({ ...draft, lines: draft.lines.map((item, i) => i === index ? { ...item, memo: e.target.value } : item) })} /><button aria-label="行を削除" onClick={() => setDraft({ ...draft, lines: draft.lines.filter((_, i) => i !== index) })}>×</button></div>)}<button className="button" onClick={() => setDraft({ ...draft, lines: [...draft.lines, { id: uid(), name: '', amountYen: 0, memo: '' }] })}>＋ 行を追加</button></div><p className="muted">変更は既存オーダーへ自動反映されません。オーダー詳細から個別に適用できます。</p><div className="modal-actions"><button className="button" onClick={() => setDraft(null)}>キャンセル</button><button className="button primary" onClick={async () => { if (await onSend({ type: 'costSet.save', set: draft }, { notice: '素材(定型入力)セットを保存しました' })) setDraft(null); }}>保存する</button></div></Modal>}
    {deleting && <Modal onClose={() => setDeleting(null)}><p className="eyebrow">MATERIAL PRESET</p><h2>「{deleting.name}」を削除しますか？</h2><p className="muted">この素材(定型入力)セットを一覧から削除します。既存オーダーに適用済みの原価行は変更されません。</p><div className="modal-actions"><button className="button" onClick={() => setDeleting(null)}>キャンセル</button><button className="button danger" onClick={async () => { if (await onSend({ type: 'costSet.delete', setId: deleting.id }, { notice: '素材(定型入力)セットを削除しました' })) setDeleting(null); }}>削除する</button></div></Modal>}</>;
}

function Modal({ children, onClose }) {
  return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className="modal" role="dialog" aria-modal="true"><button className="modal-close" aria-label="閉じる" onClick={onClose}>×</button>{children}</div></div>;
}
function StartWork({ order, activeCount, onClose, onStart }) {
  const [people, setPeople] = useState(1);
  return <><p className="eyebrow">START WORK · 製版</p><h2>作業を開始</h2><p className="muted">対象: <strong>{order?.customerName || 'オーダー'}</strong> · {order?.content}</p><Field label="作業スタッフ人数（職員を除く） *"><input type="number" min="1" value={people} onChange={(e) => setPeople(e.target.value)} /></Field><p className="muted">同時作業 {activeCount} / 3 件</p>{activeCount >= 3 && <p className="error-text">同時に開始できる作業は最大3件です。</p>}<div className="modal-actions"><button className="button" onClick={onClose}>キャンセル</button><button className="button primary" disabled={activeCount >= 3 || Number(people) < 1} onClick={() => onStart(people)}>開始</button></div></>;
}
function WorkDetail({ session, order, clock, onSend, onClose }) {
  const [count, setCount] = useState('');
  const [staffHelp, setStaffHelp] = useState(false);
  const [assistancePeople, setAssistancePeople] = useState(1);
  const [memo, setMemo] = useState('');
  if (!session) return null;
  const ms = sessionDuration(session, clock);
  const assisting = session.assistanceSegments?.some((segment) => segment.endedAt == null);
  return <><p className="eyebrow">ACTIVE SESSION · 製版</p><h2>{order?.customerName || '作業詳細'}</h2><div className="work-clock">{prettyTime(ms)}<small>{session.status === 'paused' ? '停止中' : '作業中'}</small></div><div className="work-control"><button className="button" onClick={() => onSend({ type: session.status === 'running' ? 'session.pause' : 'session.resume', sessionId: session.id })}>{session.status === 'running' ? '⏸ 一時停止' : '▶ 再開'}</button><span>作業スタッフ {session.people} 人</span></div><section className="assist-control"><strong>職員補助</strong><span>計測: {prettyTime(assistanceDuration(session, clock))}</span>{!assisting && <Field label="補助した職員の人数"><input type="number" min="1" value={assistancePeople} onChange={(e) => setAssistancePeople(e.target.value)} /></Field>}<button className="button" disabled={session.status !== 'running' && !assisting} onClick={() => onSend({ type: assisting ? 'session.assist.stop' : 'session.assist.start', sessionId: session.id, people: assistancePeople })}>{assisting ? '職員補助を終了' : '職員補助を開始'}</button></section><Field label="完了枚数 *"><input type="number" min="0" placeholder="0も入力できます" value={count} onChange={(e) => setCount(e.target.value)} /></Field><Field label="メモ"><textarea rows="3" value={memo} onChange={(e) => setMemo(e.target.value)} /></Field><div className="modal-actions"><button className="button" onClick={onClose}>閉じる</button><button className="button primary" disabled={count === ''} onClick={async () => { if (await onSend({ type: 'session.complete', sessionId: session.id, completedQuantity: count, staffHelp, memo }, { notice: '作業記録が完了しました' })) onClose(); }}>作業を完了</button></div></>;
}
function RecordEditor({ session, onClose, onSave }) {
  const [count, setCount] = useState(session?.completedQuantity ?? 0);
  const [hours, setHours] = useState(session ? (sessionDuration(session) / 3_600_000).toFixed(1) : 0);
  const [people, setPeople] = useState(session?.people ?? 1);
  const [staffHelp, setStaffHelp] = useState(session?.staffHelp ?? false);
  const [memo, setMemo] = useState(session?.memo ?? '');
  if (!session) return null;
  return <><p className="eyebrow">EDIT WORK LOG</p><h2>制作実績を修正</h2><div className="form-grid"><Field label="印刷枚数"><input type="number" min="0" value={count} onChange={(e) => setCount(e.target.value)} /></Field><Field label="作業時間（h）"><input type="number" min="0" step="0.1" value={hours} onChange={(e) => setHours(e.target.value)} /></Field><Field label="人数"><input type="number" min="1" value={people} onChange={(e) => setPeople(e.target.value)} /></Field></div><label className="checkbox"><input type="checkbox" checked={staffHelp} onChange={(e) => setStaffHelp(e.target.checked)} /> 職員補助あり</label><Field label="メモ"><textarea rows="3" value={memo} onChange={(e) => setMemo(e.target.value)} /></Field><div className="modal-actions"><button className="button" onClick={onClose}>キャンセル</button><button className="button primary" onClick={() => onSave({ completedQuantity: count, durationOverrideMs: Number(hours) * 3_600_000, people, staffHelp, memo })}>修正を保存</button></div></>;
}
