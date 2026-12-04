'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { financialRows, isDueSoon, isPlateOnly, orderTargetQuantity, orderUnit, perSheetCostYen, profitYen, progress, requiredUnitPriceYen, sheetsPerHour, totalQuantity } from '../lib/domain.mjs';
import { assistanceDuration, completedForOrder, filterOrders, sessionDuration, unreviewedSessions, workStaffCountForOrder, workStatusForOrder } from '../lib/actions.mjs';
import { EstimateDetail } from './estimate-ui.jsx';
import { EstimateSettings } from './settings-ui.jsx';
import { CatalogPicker } from './catalog-picker.jsx';
import { NumericInput } from './numeric-input.jsx';
import { QuotationSimulation } from './quotation-ui.jsx';
import { calculatedBodySaleYen, defaultEstimateSettings, isDtfPrintMethod } from '../lib/estimate.mjs';
import { getOrderHourlyPerformance } from '../lib/performance.mjs';
import { formatProgressStatus, getOrderReviewStatus } from '../lib/order-progress-steps.mjs';
import TutorialSpotlight from './tutorial-spotlight';
import StaffPermissionIntro from './staff-permission-intro';
import { networkError, readApiResponse } from '../lib/client-api-error.mjs';
import { exportRecordsPdf } from '../lib/records-pdf.mjs';
import { notifyError, notifySuccess, notifyWarning } from '../lib/toast-store.mjs';

const yen = (value) => {
  const amount = Math.trunc(Number(value || 0));
  return `${amount < 0 ? '-' : ''}¥${Math.abs(amount).toLocaleString('ja-JP')}`;
};
const uid = () => crypto.randomUUID();
const prettyTime = (ms) => {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor(seconds % 3600 / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};
const asDate = (value) => value ? new Date(value).toLocaleDateString('ja-JP') : '—';

function useLiveClock(enabled) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    setNow(Date.now());
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [enabled]);
  return now;
}

function ActiveWorkBar({ active, orders, onOpenOrder }) {
  const hasRunning = active.some((session) => session.status === 'running');
  const clock = useLiveClock(hasRunning);
  return <div className="active-bar"><strong>進行中の作業</strong>{active.map((session) => {
    const linked = orders.find((entry) => entry.id === session.orderId);
    return <button type="button" key={session.id} className="timer-chip" onClick={() => onOpenOrder(session.orderId)}>
      <span className={session.status === 'running' ? 'live-dot' : 'pause-dot'} />{linked?.customerName || '削除済みオーダー'} <b>{prettyTime(sessionDuration(session, clock))}</b><small>{session.status === 'paused' ? '停止中' : '作業中'}</small>
    </button>;
  })}</div>;
}

export default function Dashboard() {
  const path = usePathname() || '/';
  const router = useRouter();
  const [snapshot, setSnapshot] = useState(null);
  const [modal, setModal] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [staffIntro, setStaffIntro] = useState(false);
  const [staffTutorial, setStaffTutorial] = useState(false);
  const closeStaffTutorial = useCallback(() => { sessionStorage.removeItem('staff-permission-tutorial'); setStaffTutorial(false); }, []);
  useEffect(() => { setIsAdmin(document.body.dataset.staffRole === 'admin'); }, []);

  async function reload() {
    try {
      const response = await fetch('/api/state', { cache: 'no-store', signal: AbortSignal.timeout(20000) });
      const body = await readApiResponse(response, '読み込み');
      if (!response.ok) throw new Error(body.error || '読み込みに失敗しました');
      setSnapshot(body);
      setLoading(false);
    } catch (error) {
      notifyError(networkError(error, '読み込み'));
      setLoading(false);
    }
  }
  useEffect(() => { reload(); }, []);
  useEffect(() => {
    const onFocus = () => reload();
    window.addEventListener('focus', onFocus);
    return () => { window.removeEventListener('focus', onFocus); };
  }, []);

  async function send(action, options = {}) {
    if (!snapshot) return false;
    const role = document.body.dataset.staffRole;
    if (role === 'viewer' || (role !== 'admin' && ['order.delete', 'session.delete'].includes(action.type))) {
      notifyError('この操作は許可されていません');
      return false;
    }
    try {
      const response = await fetch('/api/state', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: snapshot.revision, action }),
        signal: AbortSignal.timeout(20000),
      });
      const body = await readApiResponse(response, '保存');
      if (!response.ok) {
        if (body.code === 'CONFLICT') {
          setSnapshot({ revision: body.revision, state: body.state });
          notifyWarning(body.error);
        } else if (body.error?.includes('総枚数を超えています') || body.error?.includes('予定版数を超えています')) {
          setModal({ type: 'overflow', orderId: action.orderId || snapshot.state.sessions.find((s) => s.id === action.sessionId)?.orderId });
          notifyError(body.error);
        } else notifyError(body.error || '保存に失敗しました');
        return false;
      }
      setSnapshot(body);
      if (options.notice) notifySuccess(options.notice);
      return true;
    } catch (error) {
      notifyError(networkError(error, '保存'));
      return false;
    }
  }

  const state = snapshot?.state;
  const openOrders = state?.orders.filter((order) => !order.deletedAt) || [];
  const active = state?.sessions.filter((session) => ['running', 'paused'].includes(session.status)) || [];
  const openWorkTimer = (orderId) => {
    setModal({ type: 'workProgress', orderId });
  };
  const unreviewed = state ? unreviewedSessions(state) : [];
  const idMatch = path.match(/^\/orders\/([^/]+)(?:\/(edit))?$/);
  const order = idMatch && idMatch[1] !== 'new' ? state?.orders.find((entry) => entry.id === idMatch[1] && !entry.deletedAt) : null;
  const section = path === '/' ? 'home' : path === '/orders' ? 'orders' : path === '/orders/new' ? 'new' : path === '/records' ? 'records' : path === '/estimate-settings' ? 'estimate-settings' : path === '/estimate-simulation' ? 'estimate-simulation' : idMatch?.[2] ? 'edit' : idMatch ? 'detail' : 'home';

  return (
    <div className="shell">
      <header className="topbar">
        <button className="brand" onClick={() => router.push('/')}><span className="brand-icon">P</span><span>PRINT <small>ORDER DESK</small></span></button>
        <nav aria-label="メインナビゲーション">
          {[['/', 'ホーム'], ['/orders', 'オーダー'], ['/records', '制作実績'], ['/estimate-settings', '見積設定・素材登録'], ['/estimate-simulation', 'お見積もりシミュレーション']].map(([href, label]) =>
            <button key={href} className={path === href ? 'nav-link active' : 'nav-link'} onClick={() => router.push(href)}>{label}</button>)}
        </nav>
        {isAdmin && <button type="button" className="tutorial-start" onClick={() => setStaffIntro(true)}>利用者の登録と権限変更について</button>}
        <button className="button primary new-top" onClick={() => router.push('/orders/new')}>＋ 新規オーダー</button>
      </header>
      {section !== 'estimate-simulation' && active.length > 0 && <ActiveWorkBar active={active} orders={state.orders} onOpenOrder={(orderId) => router.push(`/orders/${orderId}`)} />}
      {section !== 'estimate-simulation' && unreviewed.length > 0 && <div className="review-alert" role="alert"><span>未確認の制作実績があります（{unreviewed.length}件）</span><button onClick={() => router.push('/records')}>制作実績を確認 →</button></div>}
      <main className="page">
        {loading ? <div className="loading">読み込み中…</div> : !state ? <div className="empty">データに接続できませんでした。<button className="button" onClick={reload}>再読み込み</button></div> :
          section === 'home' ? <Home state={state} orders={openOrders} onNavigate={router.push} onWork={openWorkTimer} onDelete={(id) => setModal({ type: 'delete', orderId: id })} /> :
          section === 'orders' ? <Orders state={state} onNavigate={router.push} onWork={openWorkTimer} onDelete={(id) => setModal({ type: 'delete', orderId: id })} /> :
          section === 'new' || section === 'edit' ? <OrderForm key={order?.id || 'new'} order={section === 'edit' ? order : null} settings={state.estimateSettings || defaultEstimateSettings()} onCancel={() => router.push(order ? `/orders/${order.id}` : '/orders')} onSave={async (value) => {
            const newId = value.id || uid();
            const ok = await send({ type: order ? 'order.update' : 'order.create', orderId: order?.id, order: { ...value, id: newId } }, { notice: 'オーダーを保存しました' });
            if (ok) router.push(`/orders/${newId}`);
          }} /> :
          section === 'detail' && order ? <EstimateDetail key={order.id} order={order} state={state} onNavigate={router.push} onSend={send} onModal={setModal} /> :
          section === 'estimate-settings' ? <EstimateSettings state={state} onSend={send} /> :
          section === 'estimate-simulation' ? <QuotationSimulation state={state} /> :
          section === 'records' ? <Records state={state} onSend={send} onModal={setModal} /> :
          <div className="empty">オーダーが見つかりません。<button className="button" onClick={() => router.push('/orders')}>一覧へ戻る</button></div>}
      </main>
      <footer>PRINT ORDER DESK <span>制作の流れを、ひとつの場所に。</span></footer>
      {staffTutorial && <TutorialSpotlight target="[data-tutorial='staff-link']" instruction="ここを押して職員台帳を開きます。次の画面で、変更したい職員の権限欄を選びます。" onClose={closeStaffTutorial} />}
      {staffIntro && <StaffPermissionIntro onClose={() => setStaffIntro(false)} onNext={() => { setStaffIntro(false); sessionStorage.setItem('staff-permission-tutorial', '1'); setStaffTutorial(true); }} />}
      {modal && state && <Modal onClose={() => setModal(null)}>
        {modal.type === 'workProgress' && <WorkProgressModal order={state.orders.find((entry) => entry.id === modal.orderId)} state={state} activeCount={active.length} onSend={send} onClose={() => setModal(null)} onEditStaff={() => { setModal(null); router.push(`/orders/${modal.orderId}`); }} />}
        {modal.type === 'start' && <StartWork order={state.orders.find((entry) => entry.id === modal.orderId)} settings={state.estimateSettings} activeCount={active.length} onClose={() => setModal(null)} onEditStaff={() => { setModal(null); router.push(`/orders/${modal.orderId}`); }} onStart={async () => {
          const ok = await send({ type: 'session.start', id: uid(), orderId: modal.orderId });
          if (ok) setModal(null);
        }} />}
        {modal.type === 'work' && <WorkDetail session={state.sessions.find((entry) => entry.id === modal.sessionId)} order={state.orders.find((entry) => entry.id === state.sessions.find((s) => s.id === modal.sessionId)?.orderId)} onSend={send} onClose={() => setModal(null)} />}
        {modal.type === 'confirmWorkStarted' && <div><p className="eyebrow">制作実績の確認</p><h2>作業に着手しましたか？</h2><p className="muted">このオーダーは「未着手」です。作業に着手している場合は制作実績の記録へ進んでください。</p><div className="modal-actions"><button className="button" onClick={() => setModal(null)}>いいえ、戻る</button><button className="button primary" onClick={() => { const confirm = modal.onConfirm; setModal(null); confirm(); }}>はい、記録を続ける</button></div></div>}
        {modal.type === 'createRecord' && <CreateRecord order={state.orders.find((entry) => entry.id === modal.orderId)} onClose={() => setModal(null)} onSave={async (values) => { if (await send({ type: 'record.create', id: uid(), orderId: modal.orderId, ...values }, { notice: '制作実績を記録しました' })) setModal(null); }} />}
        {modal.type === 'overflow' && <div><p className="eyebrow">進捗を確認</p><h2>{isPlateOnly(state.orders.find((entry) => entry.id === modal.orderId)) ? '予定版数' : '総枚数'}を超えています、修正しますか？</h2><p className="muted">この変更は保存されていません。注文の数量を修正してから操作をやり直してください。</p><div className="modal-actions"><button className="button" onClick={() => setModal(null)}>戻る</button><button className="button primary" onClick={() => { setModal(null); router.push(`/orders/${modal.orderId}/edit`); }}>予定数量を修正</button></div></div>}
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
        {modal.type === 'record' && <RecordEditor session={state.sessions.find((entry) => entry.id === modal.sessionId)} order={state.orders.find((entry) => entry.id === state.sessions.find((session) => session.id === modal.sessionId)?.orderId)} onClose={() => setModal(null)} onSave={async (values) => { if (await send({ type: 'session.update', sessionId: modal.sessionId, ...values }, { notice: '制作実績を更新しました' })) setModal(null); }} />}
        {modal.type === 'recordDetail' && <RecordDetail session={state.sessions.find((entry) => entry.id === modal.sessionId)} order={state.orders.find((entry) => entry.id === state.sessions.find((session) => session.id === modal.sessionId)?.orderId)} onClose={() => setModal(null)} onReview={async () => { if (await send({ type: 'session.review', sessionId: modal.sessionId }, { notice: '制作実績を確認済みにしました' })) setModal(null); }} />}
        {modal.type === 'deleteRecord' && <div>
          <p className="eyebrow">制作実績の削除</p>
          <h2>この制作履歴を削除しますか？</h2>
          <p className="muted">{state.orders.find((entry) => entry.id === state.sessions.find((session) => session.id === modal.sessionId)?.orderId)?.customerName || '削除済みオーダー'} · {asDate(state.sessions.find((entry) => entry.id === modal.sessionId)?.completedAt)} · {state.sessions.find((entry) => entry.id === modal.sessionId)?.completedQuantity} 枚</p>
          <p className="muted">この記録を削除すると、オーダーの進捗と制作実績の集計を更新します。</p>
          <div className="modal-actions"><button className="button" onClick={() => setModal(null)}>キャンセル</button><button className="button danger" onClick={async () => { if (await send({ type: 'session.delete', sessionId: modal.sessionId }, { notice: '制作履歴を削除しました' })) setModal(null); }}>削除する</button></div>
        </div>}
      </Modal>}
    </div>
  );
}

function Home({ state, orders, onNavigate, onWork, onDelete }) {
  const counts = { '未着手': 0, '着手中': 0, '中断': 0, '完了': 0, soon: 0 };
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });
  orders.forEach((order) => {
    const total = orderTargetQuantity(order), done = completedForOrder(state, order.id);
    counts[workStatusForOrder(state, order.id)]++;
    if (done < total && isDueSoon(order.dueDate, today)) counts.soon++;
  });
  const recent = filterOrders(state, { sort: 'due-asc' }).slice(0, 5);
  return <><div className="hero"><div><p className="eyebrow">PRODUCTION OVERVIEW</p><h1>今日の制作を、<br/>見渡せる場所に。</h1><p>オーダー、進捗、作業時間をひとつの画面で。</p><button className="button primary large" onClick={() => onNavigate('/orders/new')}>＋ 新規オーダーを登録</button></div><div className="hero-graphic"><span>ORDER</span><b>{String(orders.length).padStart(2, '0')}</b><i>ACTIVE PRODUCTION</i></div></div>
    <div className="stats"><Stat value={orders.length} label="すべてのオーダー" /><Stat value={counts['未着手']} label="未着手" /><Stat value={counts['着手中']} label="着手中" /><Stat value={counts['中断']} label="中断" /><Stat value={counts['完了']} label="完了" /><Stat value={counts.soon} label="納期7日以内" /></div>
    <section className="panel"><div className="section-head"><div><p className="eyebrow">UPCOMING</p><h2>オーダーの状況</h2></div><button className="text-link" onClick={() => onNavigate('/orders')}>一覧を見る →</button></div>{recent.length ? <OrderTable orders={recent} state={state} onNavigate={onNavigate} onWork={onWork} onDelete={onDelete} compact /> : <Empty message="まだオーダーがありません。最初のオーダーを登録してください。" />}</section>
    <div className="quick-links"><button onClick={() => onNavigate('/records')}>制作実績を見る <span>↗</span></button></div></>;
}

function Stat({ value, label }) { return <div className="stat"><strong>{value}</strong><span>{label}</span></div>; }
function Empty({ message }) { return <p className="empty">{message}</p>; }

function Orders({ state, onNavigate, onWork, onDelete }) {
  const [query, setQuery] = useState(''), [status, setStatus] = useState('all'), [sort, setSort] = useState('due-asc');
  const orders = useMemo(() => filterOrders(state, { query, status, sort }), [state, query, status, sort]);
  return <><PageHeading eyebrow="ORDERS" title="オーダー一覧" description="納期と進捗を確認し、必要な作業へすぐに進めます。" action={<button className="button primary" onClick={() => onNavigate('/orders/new')}>＋ 新規オーダー</button>} />
    <div className="filters"><input aria-label="顧客名・内容を検索" placeholder="顧客名・内容を検索" value={query} onChange={(event) => setQuery(event.target.value)} /><select aria-label="進捗で絞り込み" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">すべての進捗</option><option value="todo">未着手</option><option value="running">着手中</option><option value="paused">中断</option><option value="done">完了</option></select><select aria-label="並べ替え" value={sort} onChange={(event) => setSort(event.target.value)}><option value="due-asc">納期が近い順</option><option value="due-desc">納期が遠い順</option><option value="updated">更新が新しい順</option></select><span>{orders.length} 件</span></div>
    <section className="panel">{orders.length ? <OrderTable orders={orders} state={state} onNavigate={onNavigate} onWork={onWork} onDelete={onDelete} /> : <Empty message="条件に合うオーダーがありません。" />}</section></>;
}

function OrderTable({ orders, state, onNavigate, onWork, onDelete, compact }) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>顧客名</th><th>内容</th><th>プリント方法</th><th>納期</th>{!compact && <th>引き渡し日</th>}<th>進捗</th><th>操作</th></tr></thead><tbody>{orders.map((order) => {
    const info = progress(orderTargetQuantity(order), completedForOrder(state, order.id), orderUnit(order));
    const status = workStatusForOrder(state, order.id);
    const reviewStatus = getOrderReviewStatus(state, order);
    return <tr key={order.id}><td><button className="row-link" onClick={() => onNavigate(`/orders/${order.id}`)}>{order.customerName}</button></td><td>{order.content || '—'}</td><td>{order.printMethod || '—'}</td><td>{order.dueDate || '—'}</td>{!compact && <td>{order.handoffDate || '—'}</td>}<td><div className="order-progress-badges"><span className={`status ${status === '完了' ? 'done' : status === '着手中' ? 'doing' : status === '中断' ? 'paused' : ''}`}>{formatProgressStatus(status)}</span>{reviewStatus && <button type="button" className={`review-status-link ${reviewStatus === '実績確認済' ? 'reviewed' : 'unreviewed'}`} onClick={() => onNavigate(`/records?order=${order.id}`)}>{reviewStatus}</button>}</div><small className="progress-count">{info.text}</small></td><td><div className="row-actions"><button onClick={() => onNavigate(`/orders/${order.id}`)}>詳細</button><button onClick={() => onWork(order.id)}>作業進捗の記録</button><button className="delete-action" aria-label={`${order.customerName}を削除`} onClick={() => onDelete(order.id)}>削除</button></div></td></tr>;
  })}</tbody></table></div>;
}

function PageHeading({ eyebrow, title, description, action }) { return <div className="page-heading"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>; }

function defaultDtfMaterials(settings) {
  const list = settings?.materials || [];
  const opp = list.find((item) => item.id === 'opp') || list.find((item) => String(item.name || '').toUpperCase().includes('OPP'));
  return opp ? [structuredClone(opp)] : [];
}

function OrderForm({ order, settings, onCancel, onSave }) {
  const withCalculatedSale = (body) => ({
    ...body,
    saleYen: body.costYen !== '' && Number.isInteger(Number(body.costYen)) && Number(body.costYen) >= 0
      ? calculatedBodySaleYen(body.costYen) : '',
  });
  const withPreservedSale = (body) => (body.saleYen === '' || body.saleYen == null ? withCalculatedSale(body) : body);
  const [materialsTouched, setMaterialsTouched] = useState(() => Boolean(order));
  const [form, setForm] = useState(() => {
    const savedInput = order?.orderInput || order?.estimate?.input;
    const savedSettings = order?.estimate?.settings || settings;
    const bodyId = savedInput?.bodyId || settings.bodies[0]?.id || 'custom-body';
    const body = (savedInput?.body?.id === bodyId ? savedInput.body : null) || savedSettings.bodies.find((entry) => entry.id === bodyId) || { id: 'custom-body', name: '', costYen: 0, saleYen: 0, memo: '' };
    const quantity = savedInput?.quantity ?? (order ? totalQuantity(order.items) : 1);
    const legacyMultiple = Boolean(order && !savedInput && order.items.length > 1);
    const bodyLines = savedInput?.bodyLines || [{ id: order?.items?.[0]?.id || uid(), bodyId: body.id, body: withPreservedSale(structuredClone(body)), quantity }];
    const initialPrintMethod = order?.printMethod || savedInput?.printMethod || '';
    return {
      ...(order ? structuredClone(order) : { customerName: '', content: '', printMethod: '', dueDate: '', handoffDate: '', costLines: [] }),
      items: order ? structuredClone(order.items) : bodyLines.map((line) => ({ id: line.id, quantity: line.quantity })),
      orderInput: {
        ...savedInput,
        kind: savedInput?.kind || 'print',
        printMethod: initialPrintMethod,
        bodyId: body.id, body: withPreservedSale(structuredClone(body)), quantity,
        ...(!legacyMultiple ? { bodyLines: structuredClone(bodyLines) } : {}),
        dtfSheets: structuredClone(savedInput?.dtfSheets || []).map((sheet) => ({
          id: sheet.id || uid(),
          name: sheet.name || '',
          costYen: sheet.costYen !== undefined ? sheet.costYen : (sheet.unitYen ?? ''),
          saleYen: sheet.saleYen !== undefined ? sheet.saleYen : (sheet.unitYen ?? ''),
          quantity: sheet.quantity ?? 1,
        })),
        otherItems: structuredClone(savedInput?.otherItems || []).map((item) => ({
          id: item.id || uid(),
          name: item.name || '',
          quantity: item.quantity ?? 1,
          costYen: item.costYen ?? 0,
          saleYen: item.saleYen ?? 0,
          memo: item.memo || '',
        })),
        colors: savedInput?.colors ?? 1, locations: savedInput?.locations ?? 1,
        plates: isDtfPrintMethod(initialPrintMethod) ? 0 : (savedInput?.plates ?? 1),
        printTierFrom: savedInput?.printTierFrom ?? '',
        printUnitYen: savedInput?.printUnitYen ?? '',
        materials: structuredClone(savedInput?.materials || settings.materials),
        otherCosts: structuredClone(savedInput?.otherCosts || []),
        plateMinutes: savedInput?.plateMinutes ?? 0,
      },
    };
  });
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const addMenuRef = useRef(null);
  const initialBodyQtyRef = useRef(Number(form.orderInput.quantity || 0));
  const initialOtherQtysRef = useRef(new Map((form.orderInput.otherItems || []).map((item) => [item.id, Number(item.quantity ?? 1)])));
  useEffect(() => {
    if (!addMenuOpen) return;
    const onPointerDown = (event) => { if (!addMenuRef.current?.contains(event.target)) setAddMenuOpen(false); };
    const onKeyDown = (event) => { if (event.key === 'Escape') setAddMenuOpen(false); };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [addMenuOpen]);
  const addOtherItem = () => setInput('otherItems', [...(form.orderInput.otherItems || []), { id: uid(), name: '', quantity: 1, costYen: 0, saleYen: 0, memo: '' }]);
  const updateOtherItem = (index, patch) => setInput('otherItems', (form.orderInput.otherItems || []).map((item, i) => i === index ? { ...item, ...patch } : item));
  const removeOtherItem = (index) => setInput('otherItems', (form.orderInput.otherItems || []).filter((_, i) => i !== index));
  const legacyMultiple = Boolean(order && !order.orderInput && order.items.length > 1);
  const setField = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const setInput = (key, value) => setForm((current) => ({ ...current, orderInput: { ...current.orderInput, [key]: value } }));
  const setBodyLines = (change) => setForm((current) => {
    const lines = change(current.orderInput.bodyLines);
    const quantity = lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
    const first = lines[0];
    return { ...current, orderInput: { ...current.orderInput, bodyLines: lines, bodyId: first.bodyId, body: first.body, quantity },
      items: lines.map((line) => ({ ...current.items.find((item) => item.id === line.id), id: line.id, quantity: line.quantity, modelNumber: line.body?.name || settings.bodies.find((body) => body.id === line.bodyId)?.name || '', saleUnitYen: null, costUnitYen: 0, saleYen: 0 })) };
  });
  const updateBodyLine = (index, patch) => setBodyLines((lines) => lines.map((line, i) => i === index ? { ...line, ...patch } : line));
  const addBodyLine = () => setBodyLines((lines) => [...lines, { id: uid(), bodyId: settings.bodies[0]?.id || 'custom-body', body: settings.bodies[0] ? withPreservedSale(structuredClone(settings.bodies[0])) : { id: 'custom-body', name: '', costYen: 0, saleYen: 0 }, quantity: 1 }]);
  const removeBodyLine = (index) => setBodyLines((lines) => lines.filter((_, i) => i !== index));
  const chooseKind = (kind) => setForm((current) => {
    const plateOnly = kind === 'plate-only';
    const lines = plateOnly ? [] : current.orderInput.bodyLines?.length && current.orderInput.bodyLines.every((line) => Number(line.quantity) > 0) ? current.orderInput.bodyLines : [{ id: current.items[0]?.id || uid(), bodyId: current.orderInput.bodyId, body: current.orderInput.body, quantity: 1 }];
    const quantity = plateOnly ? 0 : lines.reduce((sum, line) => sum + Number(line.quantity), 0);
    return {
      ...current,
      ...(plateOnly ? { printMethod: '' } : {}),
      orderInput: { ...current.orderInput, kind, quantity,
        ...(plateOnly ? { printMethod: '', dtfSheets: [] } : {}),
        ...(!legacyMultiple ? { bodyLines: lines } : {}),
        colors: plateOnly ? 0 : Number(current.orderInput.colors) > 0 ? current.orderInput.colors : 1,
        locations: plateOnly ? 0 : Number(current.orderInput.locations) > 0 ? current.orderInput.locations : 1,
        plates: plateOnly ? (Number(current.orderInput.plates) > 0 ? current.orderInput.plates : 1) : (Number(current.orderInput.plates) >= 0 ? current.orderInput.plates : 1) },
      items: plateOnly ? [{ ...current.items[0], id: current.items[0]?.id || uid(), quantity: 0 }] : lines.map((line) => ({ ...current.items.find((item) => item.id === line.id), id: line.id, quantity: line.quantity })),
    };
  });
  const choosePrintMethod = (method) => setForm((current) => {
    const dtf = isDtfPrintMethod(method);
    const currentSheets = current.orderInput.dtfSheets || [];
    const nextSheets = dtf && currentSheets.length === 0 && !order
      ? [{ id: uid(), name: '', costYen: '', saleYen: '', quantity: 1 }]
      : currentSheets;
    const nextMaterials = materialsTouched
      ? current.orderInput.materials
      : dtf
        ? defaultDtfMaterials(settings)
        : structuredClone(settings.materials);
    const nextPlates = dtf ? 0 : (Number(current.orderInput.plates) === 0 ? 1 : current.orderInput.plates);
    return {
      ...current,
      printMethod: method,
      orderInput: {
        ...current.orderInput,
        printMethod: method,
        plates: nextPlates,
        dtfSheets: nextSheets,
        materials: nextMaterials,
      },
    };
  });
  const setDtfSheet = (index, patch) => setForm((current) => ({
    ...current,
    orderInput: {
      ...current.orderInput,
      dtfSheets: (current.orderInput.dtfSheets || []).map((sheet, i) => i === index ? { ...sheet, ...patch } : sheet),
    },
  }));
  const addDtfSheet = () => setInput('dtfSheets', [...(form.orderInput.dtfSheets || []), { id: uid(), name: '', costYen: '', saleYen: '', quantity: 1 }]);
  const removeDtfSheet = (index) => setInput('dtfSheets', (form.orderInput.dtfSheets || []).filter((_, i) => i !== index));
  const setMaterial = (index, patch) => {
    setMaterialsTouched(true);
    setForm((current) => ({
      ...current, orderInput: { ...current.orderInput, materials: current.orderInput.materials.map((item, i) => i === index ? { ...item, ...patch } : item) },
    }));
  };
  const chooseBody = (index, id) => {
    const body = settings.bodies.find((item) => item.id === id) || { id: 'custom-body', name: '', costYen: 0, saleYen: 0, memo: '' };
    updateBodyLine(index, { bodyId: body.id, body: withPreservedSale(structuredClone(body)) });
  };
  const chooseMaterial = (index, id) => {
    const material = settings.materials.find((item) => item.id === id);
    setMaterial(index, material ? structuredClone(material) : { id: uid(), name: '', unitYen: 0, formula: '単価 * 枚数', memo: '' });
  };
  const addMaterial = () => { setMaterialsTouched(true); setInput('materials', [...form.orderInput.materials, { id: uid(), name: '', unitYen: 0, formula: '単価 * 枚数', memo: '' }]); };
  const removeMaterial = (index) => { setMaterialsTouched(true); setInput('materials', form.orderInput.materials.filter((_, i) => i !== index)); };
  const setOtherCost = (index, patch) => setForm((current) => ({ ...current, orderInput: { ...current.orderInput, otherCosts: current.orderInput.otherCosts.map((line, i) => i === index ? { ...line, ...patch } : line) } }));
  const addOtherCost = () => setInput('otherCosts', [...form.orderInput.otherCosts, { id: uid(), name: '', amountYen: '' }]);
  const removeOtherCost = (index) => setInput('otherCosts', form.orderInput.otherCosts.filter((_, i) => i !== index));
  const plateOnly = form.orderInput.kind === 'plate-only';
  const isDtf = !plateOnly && isDtfPrintMethod(form.printMethod);
  const showOrderSections = plateOnly || Boolean(form.printMethod) || Boolean(order);
  const legacyPrintMethod = form.printMethod && !['シルクスクリーン', 'DTF'].includes(form.printMethod) ? form.printMethod : '';
  const save = (event) => { event.preventDefault(); onSave(form); };
  return <><PageHeading eyebrow={order ? 'EDIT ORDER' : 'NEW ORDER'} title={order ? 'オーダーを編集' : '新規オーダー'} description="注文内容と材料を登録します。" />
    <form onSubmit={save}><section className="panel form-panel"><h2>基本情報</h2><div className="form-grid"><Field label="注文種別 *"><select value={form.orderInput.kind} disabled={legacyMultiple} onChange={(e) => chooseKind(e.target.value)}><option value="print">印刷込み</option><option value="plate-only">製版のみ</option></select></Field><Field label="顧客名 *"><input required value={form.customerName} onChange={(e) => setField('customerName', e.target.value)} /></Field><Field label={`内容${order ? '' : ' *'}`}><input required={!order} value={form.content} onChange={(e) => setField('content', e.target.value)} placeholder="例: Tシャツ" /></Field><Field label={`プリント方法${!plateOnly && !order ? ' *' : ''}`}><select required={!plateOnly && !order} disabled={plateOnly} value={form.printMethod} onChange={(e) => choosePrintMethod(e.target.value)}><option value="">選択してください</option><option value="シルクスクリーン">シルクスクリーン</option><option value="DTF">DTF</option>{legacyPrintMethod && <option value={legacyPrintMethod}>{legacyPrintMethod}（既存値）</option>}</select></Field><Field label={`納期${order ? '' : ' *'}`}><input type="date" required={!order} value={form.dueDate} onChange={(e) => setField('dueDate', e.target.value)} /></Field><Field label={`引き渡し日${order ? '' : ' *'}`}><input type="date" required={!order} value={form.handoffDate} onChange={(e) => setField('handoffDate', e.target.value)} /></Field></div></section>
    {!showOrderSections ? <section className="panel form-panel"><p className="muted">プリント方法を選択すると注文内容・材料の入力欄が表示されます。</p></section> : <>
    <section className="panel form-panel"><div className="section-head"><h2>注文内容</h2>{!legacyMultiple && <div className="add-item-menu-wrap" ref={addMenuRef}><button type="button" className="button" aria-expanded={addMenuOpen} aria-haspopup="menu" onClick={() => setAddMenuOpen((open) => !open)}>＋ 注文内容を追加</button>{addMenuOpen && <div className="add-item-popover" role="menu">{!plateOnly && <button type="button" role="menuitem" onClick={() => { addBodyLine(); setAddMenuOpen(false); }}>素材</button>}<button type="button" role="menuitem" onClick={() => { addOtherItem(); setAddMenuOpen(false); }}>その他</button></div>}</div>}</div><p className="muted">{plateOnly ? '版数と材料を入力してください。ボディ・印刷の費用は計上しません。' : isDtf ? '素材ごとにボディと枚数を入力し、必要に応じてDTFシートの仕入れ単価（原価）・販売単価（売上）・枚数を追加してください。' : '素材ごとにボディと枚数を入力します。販売単価は仕入れ単価から自動計算します。'}</p>
      {!plateOnly && !legacyMultiple && <div className="order-materials">{form.orderInput.bodyLines.map((line, index) => {
        const customId = `custom-body-${line.id}`;
        const body = line.body || settings.bodies.find((entry) => entry.id === line.bodyId) || { id: customId, name: '', costYen: 0, saleYen: 0, memo: '' };
        const preset = settings.bodies.some((entry) => entry.id === line.bodyId) ? line.bodyId : '';
        return <div className="item-card" key={line.id}><div className="item-title"><strong>素材 {index + 1}</strong>{form.orderInput.bodyLines.length > 1 && <button type="button" onClick={() => removeBodyLine(index)}>削除</button>}</div><div className="form-grid">
          <Field label="ボディの候補"><CatalogPicker items={settings.bodies} value={preset} onChoose={(id) => chooseBody(index, id)} label={`素材 ${index + 1} のボディ候補`} storageKey="recent-bodies" filterMode="body" /></Field>
          <Field label="ボディ名 *"><input required value={body.name} onChange={(e) => updateBodyLine(index, { bodyId: customId, body: { ...body, id: customId, name: e.target.value } })} /></Field>
          <Field label="枚数 *"><NumericInput min={1} required value={line.quantity} onChange={(value) => updateBodyLine(index, { quantity: value })} /></Field>
          <Field label="仕入れ単価（円）"><NumericInput min={0} required value={body.costYen} onChange={(value) => updateBodyLine(index, { bodyId: customId, body: withCalculatedSale({ ...body, id: customId, costYen: value }) })} /></Field>
          <Field label="販売単価（円・自動計算）"><input type="text" inputMode="numeric" value={body.saleYen ?? ''} readOnly /></Field>
          <Field label="ボディのメモ"><input value={body.memo || ''} onChange={(e) => updateBodyLine(index, { bodyId: customId, body: { ...body, id: customId, memo: e.target.value } })} /></Field>
        </div></div>;
      })}</div>}
      {(form.orderInput.otherItems || []).length > 0 && <div className="order-materials">
        {Boolean(order) && !plateOnly && Number(form.orderInput.quantity || 0) !== initialBodyQtyRef.current && <p className="qty-change-alert" role="alert">⚠ 注文枚数が変更されました（{initialBodyQtyRef.current}枚 → {Number(form.orderInput.quantity || 0)}枚）。「その他」の枚数・原価・売上もあわせて確認してください。</p>}
        {(form.orderInput.otherItems || []).map((item, index) => {
          const initialQty = initialOtherQtysRef.current.get(item.id);
          const qtyChanged = initialQty !== undefined && Number(item.quantity) !== initialQty;
          return <div className={`item-card${qtyChanged ? ' item-card-warning' : ''}`} key={item.id || index}>
            <div className="item-title"><strong>その他 {index + 1}</strong><button type="button" onClick={() => removeOtherItem(index)}>削除</button></div>
            {qtyChanged && <p className="qty-change-alert" role="alert">⚠ 枚数が変更されました（{initialQty} → {item.quantity}）。原価・売上の金額に修正が必要か確認してください。</p>}
            <div className="form-grid">
              <Field label="名前 *"><input required placeholder="例: 梱包・OPP袋" value={item.name || ''} onChange={(e) => updateOtherItem(index, { name: e.target.value })} /></Field>
              <Field label="枚数 *"><NumericInput min={1} required value={item.quantity} onChange={(value) => updateOtherItem(index, { quantity: value })} /></Field>
              <Field label="原価"><NumericInput min={0} value={item.costYen} onChange={(value) => updateOtherItem(index, { costYen: value })} /></Field>
              <Field label="売上"><NumericInput min={0} value={item.saleYen} onChange={(value) => updateOtherItem(index, { saleYen: value })} /></Field>
              <Field label="メモ"><input placeholder="任意（例: 20枚超過分）" value={item.memo || ''} onChange={(e) => updateOtherItem(index, { memo: e.target.value })} /></Field>
            </div>
          </div>;
        })}
      </div>}
      {isDtf && <div className="order-materials"><div className="section-head"><h3>DTFシート</h3><button type="button" className="button" onClick={addDtfSheet}>＋ DTFシートを追加</button></div>{(form.orderInput.dtfSheets || []).length ? (form.orderInput.dtfSheets || []).map((sheet, index) => (
        <div className="item-card" key={sheet.id || index}><div className="item-title"><strong>DTFシート {index + 1}</strong><button type="button" onClick={() => removeDtfSheet(index)}>削除</button></div><div className="form-grid">
          <Field label="シート名・メモ（任意）"><input placeholder="例: A3シート" value={sheet.name || ''} onChange={(e) => setDtfSheet(index, { name: e.target.value })} /></Field>
          <Field label="仕入れ単価（円） *"><NumericInput min={0} required value={sheet.costYen !== undefined ? sheet.costYen : (sheet.unitYen ?? '')} onChange={(value) => setDtfSheet(index, { costYen: value })} /></Field>
          <Field label="枚数 *"><NumericInput min={1} required value={sheet.quantity} onChange={(value) => setDtfSheet(index, { quantity: value })} /></Field>
          <Field label="販売単価（円） *"><NumericInput min={0} required value={sheet.saleYen !== undefined ? sheet.saleYen : (sheet.unitYen ?? '')} onChange={(value) => setDtfSheet(index, { saleYen: value })} /></Field>
        </div></div>
      )) : <p className="muted">DTFシートはまだ追加されていません（0件のままでも保存できます）。</p>}</div>}
      <div className="form-grid">
        {!plateOnly && legacyMultiple && <><Field label="ボディ名 *"><input required value={form.orderInput.body.name} onChange={(e) => setInput('body', { ...form.orderInput.body, name: e.target.value })} /></Field><Field label="合計枚数"><input value={form.orderInput.quantity} readOnly /></Field></>}
        {!plateOnly && <><Field label="色数 *"><NumericInput min={1} required value={form.orderInput.colors} onChange={(value) => setInput('colors', value)} /></Field>
        <Field label="プリント箇所数 *"><NumericInput min={1} required value={form.orderInput.locations} onChange={(value) => setInput('locations', value)} /></Field></>}
        {!isDtf && <Field label="版数 *"><NumericInput min={plateOnly ? 1 : 0} required value={form.orderInput.plates} onChange={(value) => setInput('plates', value)} /></Field>}
        {!plateOnly && <><Field label="プリント単価の候補"><select value={form.orderInput.printTierFrom} onChange={(e) => { setInput('printTierFrom', e.target.value); setInput('printUnitYen', e.target.value === '' ? '' : settings.printTiers.find((tier) => String(tier.from) === e.target.value)?.yen ?? ''); }}><option value="">枚数から自動選択・自由入力</option>{settings.printTiers.map((tier) => <option key={tier.from} value={tier.from}>{tier.from}枚から · {yen(tier.yen)}</option>)}</select></Field>
        <Field label="プリント単価（円）"><NumericInput min={0} placeholder="空欄なら段階表から自動計算" value={form.orderInput.printUnitYen} onChange={(value) => setInput('printUnitYen', value)} /></Field></>}
      </div>{legacyMultiple && <p className="muted">既存の複数品目の合計枚数を表示しています。品目ごとの枚数は維持されます。</p>}
    </section>
    <section className="panel form-panel"><div className="section-head"><h2>材料</h2><button type="button" className="button" onClick={addMaterial}>＋ 材料を追加</button></div><p className="muted">設定済みの材料を選ぶか、材料名・費用・計算式を自由入力してください。</p>
      <div className="order-materials">{form.orderInput.materials.map((material, index) => <div className="item-card" key={index}><div className="item-title"><strong>材料 {index + 1}</strong><button type="button" onClick={() => removeMaterial(index)}>削除</button></div><div className="form-grid">
        <Field label="登録済み材料"><CatalogPicker items={settings.materials} value={settings.materials.some((item) => item.id === material.id) ? material.id : ''} onChoose={(id) => chooseMaterial(index, id)} label={`材料 ${index + 1} の候補`} storageKey="recent-materials" /></Field>
        <Field label="材料名 *"><input required value={material.name} onChange={(e) => setMaterial(index, { id: settings.materials.some((item) => item.id === material.id) ? uid() : material.id, name: e.target.value })} /></Field>
        <Field label="材料費（円）"><NumericInput min={0} required value={material.unitYen} onChange={(value) => setMaterial(index, { unitYen: value })} /></Field>
        <Field label="計算式 *"><input required value={material.formula} onChange={(e) => setMaterial(index, { formula: e.target.value })} /></Field>
        <Field label="メモ"><input value={material.memo || ''} onChange={(e) => setMaterial(index, { memo: e.target.value })} /></Field>
      </div></div>)}</div>
    </section>
    <section className="panel form-panel"><div className="section-head"><h2>その他</h2><button type="button" className="button" onClick={addOtherCost}>＋ 項目を追加</button></div><p className="muted">送料など、注文ごとにかかる費用を原価として追加できます。</p>
      {form.orderInput.otherCosts.length ? <div className="order-materials">{form.orderInput.otherCosts.map((line, index) => <div className="item-card" key={line.id || index}><div className="item-title"><strong>その他 {index + 1}</strong><button type="button" onClick={() => removeOtherCost(index)}>削除</button></div><div className="form-grid">
        <Field label="項目名 *"><input required placeholder="例: 送料" value={line.name} onChange={(e) => setOtherCost(index, { name: e.target.value })} /></Field>
        <Field label="金額（円） *"><NumericInput min={0} required value={line.amountYen} onChange={(value) => setOtherCost(index, { amountYen: value })} /></Field>
      </div></div>)}</div> : <p className="muted">追加の原価はありません。</p>}
    </section>
    </>}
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
    <PageHeading eyebrow={`ORDER  /  ${order.id.slice(0, 8).toUpperCase()}`} title={order.customerName} description={order.content || 'プリントオーダー'} action={<div className="heading-actions"><button className="button" onClick={() => onNavigate(`/orders/${order.id}/edit`)}>編集</button><button className="button primary" onClick={() => onModal({ type: 'workProgress', orderId: order.id })}>作業進捗の記録</button></div>} />
    <div className="detail-stats"><div><span>納期</span><strong>{order.dueDate || '未設定'}</strong></div><div><span>引き渡し日</span><strong>{order.handoffDate || '未設定'}</strong></div><div><span>進捗</span><strong>{info.text}</strong><small>{info.state}</small></div></div>
    <div className="detail-layout"><div className="detail-main">
      <section className="panel"><div className="section-head"><div><p className="eyebrow">PROFIT SHEET</p><h2>品目・素材別の利益</h2></div><div className="heading-actions"><span className="subtle">販売単価 − 原価単価 = 1枚あたり利益</span></div></div>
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

function Records({ state, onSend, onModal }) {
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const [selected, setSelected] = useState(params.get('order') || '');
  const [exportingPdf, setExportingPdf] = useState('');
  const orders = state.orders.filter((order) => !order.deletedAt);
  const allCompletedSessions = state.sessions.filter((session) => session.status === 'completed');
  const sessions = allCompletedSessions.filter((session) => !selected || session.orderId === selected).sort((a, b) => b.completedAt - a.completedAt);
  const hasUnreviewed = sessions.some((session) => !session.reviewedAt);
  const sumSheets = sessions.filter((session) => !isPlateOnly(state.orders.find((order) => order.id === session.orderId))).reduce((sum, session) => sum + session.completedQuantity, 0);
  const sumPlates = sessions.filter((session) => isPlateOnly(state.orders.find((order) => order.id === session.orderId))).reduce((sum, session) => sum + session.completedQuantity, 0);
  const sumMs = sessions.reduce((sum, session) => sum + sessionDuration(session), 0);
  const selectedOrder = orders.find((entry) => entry.id === selected);
  const hourlyByOrder = new Map(orders.map((order) => [order.id, getOrderHourlyPerformance(order, state.sessions)]));
  const selectedPerformance = selectedOrder && hourlyByOrder.get(selectedOrder.id);
  const actual = selectedPerformance?.actual;
  const runExportPdf = async (orderId) => {
    if (exportingPdf) return;
    const mode = orderId ? 'order' : 'all';
    setExportingPdf(mode);
    try {
      await exportRecordsPdf(state, orderId || '');
      notifySuccess(orderId ? 'この案件の制作実績 PDF をエクスポートしました' : '全体の制作実績 PDF をエクスポートしました');
    } catch {
      notifyError('制作実績 PDF を作成できませんでした。もう一度お試しください。');
    } finally {
      setExportingPdf('');
    }
  };
  return <><PageHeading eyebrow="WORK LOG" title="制作実績" description="オーダーごとの作業を確認し、必要に応じて記録を修正します。" action={<div className="heading-actions">
    <button type="button" className={`button${selectedOrder ? '' : ' primary'}`} disabled={Boolean(exportingPdf) || allCompletedSessions.length === 0} onClick={() => runExportPdf('')}>{exportingPdf === 'all' ? 'PDFを作成中…' : '全体の制作実績をPDF出力'}</button>
    {selectedOrder && <button type="button" className="button primary" disabled={Boolean(exportingPdf) || sessions.length === 0} onClick={() => runExportPdf(selectedOrder.id)}>{exportingPdf === 'order' ? 'PDFを作成中…' : 'この案件の制作実績をPDF出力'}</button>}
  </div>} />
    <div className="filters"><select aria-label="オーダーで絞り込み" value={selected} onChange={(e) => setSelected(e.target.value)}><option value="">すべてのオーダー</option>{orders.map((order) => <option key={order.id} value={order.id}>{order.customerName} · {order.content}</option>)}</select><span>{sessions.length} 件の記録</span></div>
    {selectedOrder?.estimate && <section className="panel"><p className="eyebrow">HOURLY PERFORMANCE</p><h2>目標時給との比較</h2>{!actual ? <p className="muted">{selectedPerformance.reason}のため時給を算出できません。</p> : <><p className="muted">見積粗利を実績人時で割った参考値です。実際の材料費・請求額の変更は含みません。</p><div className="record-summary"><div><small>作業スタッフ人時</small><b>{actual.staffHours.toFixed(2)} 人時</b></div><div><small>職員補助人時</small><b>{actual.assistanceHours.toFixed(2)} 人時</b></div><div><small>合計人時</small><b>{actual.personHours.toFixed(2)} 人時</b></div><div><small>1人1時間あたり粗利</small><b>{actual.hourlyYen == null ? '—' : yen(actual.hourlyYen)}</b></div><div><small>目標時給</small><b>{yen(selectedOrder.estimate.settings.targetHourlyYen)}</b></div><div><small>判定</small><b>{actual.met == null ? '未算出' : actual.met ? '達成' : '未達'}</b></div></div></>}</section>}
    <div className="record-summary"><div><small>印刷枚数</small><b>{sumSheets} 枚</b></div>{(sumPlates > 0 || (selectedOrder && isPlateOnly(selectedOrder))) && <div><small>完成版数</small><b>{sumPlates} 版</b></div>}<div><small>作業時間</small><b>{(sumMs / 3_600_000).toFixed(1)} h</b></div>{selectedOrder && <div><small>1時間あたり</small><b>{sheetsPerHour(isPlateOnly(selectedOrder) ? sumPlates : sumSheets, sumMs) ?? '—'} {orderUnit(selectedOrder)}</b></div>}</div>
    <section className="panel"><p className="muted">目標時給の判定は、注文ごとの見積粗利と制作実績全体の人時から計算した参考値です。</p><div className="table-scroll"><table className="data-table"><thead><tr><th>目標時給達成</th><th>粗利 / 人時</th><th>日付</th><th>案件名</th><th>完了数量</th><th>作業時間(h)</th><th>作業スタッフ</th><th>職員補助</th><th>1時間あたり</th><th>確認状態{hasUnreviewed && <span className="review-header-warning" title="未確認の制作実績があります" aria-label="未確認あり"> ⚠️</span>}</th><th>操作</th></tr></thead><tbody>{sessions.map((session) => {
      const order = state.orders.find((entry) => entry.id === session.orderId);
      const ms = sessionDuration(session);
      const performance = hourlyByOrder.get(session.orderId);
      const met = performance?.actual?.met;
      return <tr key={session.id}><td><span className={`record-target ${met == null ? 'unknown' : met ? 'met' : 'unmet'}`} title={performance?.reason || '注文全体の見積粗利と実績人時による判定'}>{met == null ? '未算出' : met ? '達成' : '未達'}</span></td><td><strong>{performance?.actual?.hourlyYen == null ? '—' : yen(performance.actual.hourlyYen)}</strong></td><td>{asDate(session.completedAt)}</td><td>{order?.customerName || '削除済みオーダー'}{order?.quantityChanged && <span className="qty-changed-badge" title={`枚数変更あり（${order.quantityChanged.from}枚 → ${order.quantityChanged.to}枚）`}>枚数変更</span>}</td><td>{session.completedQuantity} {orderUnit(order)}</td><td>{(ms / 3_600_000).toFixed(1)}</td><td>{session.people} 人</td><td>{session.assistanceSegments?.length ? `${(assistanceDuration(session) / 60000).toFixed(1)}分` : session.staffHelp ? '時間未記録' : 'なし'}</td><td><strong>{sheetsPerHour(session.completedQuantity, ms) ?? '—'} {orderUnit(order)}</strong></td><td><select aria-label={`${order?.customerName || '削除済みオーダー'}の確認状態`} className={`review-select ${session.reviewedAt ? 'reviewed' : 'unreviewed'}`} value={session.reviewedAt ? 'reviewed' : 'unreviewed'} onChange={(e) => { const reviewed = e.target.value === 'reviewed'; onSend({ type: 'session.review', sessionId: session.id, reviewed }, { notice: reviewed ? '制作実績を確認済みにしました' : '制作実績を未確認に戻しました' }); }}><option value="unreviewed">未確認</option><option value="reviewed">確認済</option></select></td><td><div className="row-actions"><button onClick={() => onModal({ type: 'recordDetail', sessionId: session.id })}>詳細</button><button onClick={() => onModal({ type: 'record', sessionId: session.id })}>修正</button><button className="delete-action" aria-label={`${order?.customerName || '削除済みオーダー'}の制作履歴を削除`} onClick={() => onModal({ type: 'deleteRecord', sessionId: session.id })}>削除</button></div></td></tr>;
    })}</tbody></table>{sessions.length === 0 && <Empty message="制作実績はまだありません。" />}</div></section></>;
}

function Modal({ children, onClose }) {
  return <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div className="modal" role="dialog" aria-modal="true"><button className="modal-close" aria-label="閉じる" onClick={onClose}>×</button>{children}</div></div>;
}
function WorkProgressModal({ order, state, activeCount, onSend, onClose, onEditStaff }) {
  const total = order ? orderTargetQuantity(order) : 0;
  const done = order ? completedForOrder(state, order.id) : 0;
  const unit = order ? orderUnit(order) : '枚';
  const [doneValue, setDoneValue] = useState(String(done));
  useEffect(() => { setDoneValue(String(done)); }, [done, order?.id]);
  if (!order) return null;
  const workStatus = workStatusForOrder(state, order.id);
  const progressLabel = formatProgressStatus(workStatus);
  const activeSession = state.sessions.find((session) => session.orderId === order.id && ['running', 'paused'].includes(session.status));
  const people = Number(workStaffCountForOrder(order, state.estimateSettings));
  const saveProgress = async (event) => {
    event.preventDefault();
    const ok = await onSend({ type: 'order.progress', orderId: order.id, completed: doneValue }, { notice: '作業進捗を保存しました' });
    if (ok && total > 0 && Number(doneValue) >= total && !activeSession) onClose();
  };
  return <>
    <p className="eyebrow">WORK PROGRESS</p>
    <h2>作業進捗の記録</h2>
    <p className="muted">対象: <strong>{order.customerName}</strong> · {order.content || 'プリントオーダー'}</p>
    <div className="work-progress-status-bar">
      <span className={`status ${workStatus === '完了' ? 'done' : workStatus === '着手中' ? 'doing' : workStatus === '中断' ? 'paused' : ''}`}>進捗: {progressLabel}</span>
      <span className="muted">完了数: <strong>{done} / {total} {unit}</strong></span>
    </div>
    <section className="work-phase work-progress-section">
      <strong>完了{unit}数の記録</strong>
      <p className="muted">指定された{unit}数（{total}{unit}）を入力して保存すると「作業完了」になります（タイマー未作動でも完了できます）。</p>
      <form className="work-progress-form" onSubmit={saveProgress}>
        <label htmlFor="modal-completed-count">完了{unit}数</label>
        <NumericInput id="modal-completed-count" min={0} max={total} required value={doneValue} onChange={(value) => setDoneValue(value)} />
        <span>/ {total} {unit}</span>
        {Number(doneValue) !== total && total > 0 && <button type="button" className="button" onClick={() => setDoneValue(String(total))}>全数入力（{total}{unit}）</button>}
        <button type="submit" className="button primary">完了{unit}数を保存</button>
      </form>
    </section>
    <div className="work-progress-divider" />
    {activeSession ? (
      <WorkDetail session={activeSession} order={order} onSend={onSend} onClose={onClose} embedded />
    ) : (
      <section className="work-phase">
        <strong>作業タイマー</strong>
        <div className="summary-row"><span>作業スタッフ人数（職員を除く）</span><b>{people} 人</b></div>
        <button type="button" className="text-link" onClick={onEditStaff}>オーダー詳細で人数を変更 →</button>
        <p className="muted">同時作業 {activeCount} / 3 件</p>
        {activeCount >= 3 && <p className="error-text">同時に開始できる作業は最大3件です。</p>}
        {people > 6 && <p className="error-text">作業スタッフ人数は最大6人です。</p>}
        <div className="modal-actions">
          <button type="button" className="button" onClick={onClose}>閉じる</button>
          <button type="button" className="button primary" disabled={activeCount >= 3 || !Number.isInteger(people) || people < 1 || people > 6} onClick={() => onSend({ type: 'session.start', id: uid(), orderId: order.id }, { notice: '作業タイマーを開始しました' })}>作業タイマーを開始</button>
        </div>
      </section>
    )}
  </>;
}
function StartWork({ order, settings, activeCount, onClose, onEditStaff, onStart }) {
  const people = Number(workStaffCountForOrder(order, settings));
  return <><p className="eyebrow">START WORK · 製版</p><h2>作業を開始</h2><p className="muted">対象: <strong>{order?.customerName || 'オーダー'}</strong> · {order?.content}</p><div className="summary-row"><span>作業スタッフ人数（職員を除く）</span><b>{people} 人</b></div><button className="text-link" onClick={onEditStaff}>オーダー詳細で人数を変更 →</button><p className="muted">同時作業 {activeCount} / 3 件</p>{activeCount >= 3 && <p className="error-text">同時に開始できる作業は最大3件です。</p>}{people > 6 && <p className="error-text">作業スタッフ人数は最大6人です。</p>}<div className="modal-actions"><button className="button" onClick={onClose}>キャンセル</button><button className="button primary" disabled={activeCount >= 3 || !Number.isInteger(people) || people < 1 || people > 6} onClick={onStart}>開始</button></div></>;
}
function WorkDetail({ session, order, onSend, onClose, embedded = false }) {
  const [assistancePeople, setAssistancePeople] = useState(1);
  const hasRunning = Boolean(
    session && (
      session.status === 'running' ||
      Object.values(session.phaseTimers || {}).some((timer) => timer?.startedAt != null) ||
      (session.assistanceSegments || []).some((segment) => segment.endedAt == null)
    ),
  );
  const clock = useLiveClock(hasRunning);
  const [manualMinutes, setManualMinutes] = useState({});
  if (!session) return null;
  const ms = sessionDuration(session, clock);
  const assisting = session.assistanceSegments?.some((segment) => segment.endedAt == null);
  const phases = isPlateOnly(order) ? [] : [['adjustment', 'サイズ調整'], ['print', 'プリント'], ['press', 'ヒートプレス〜検品〜梱包']];
  return <>{!embedded && <><p className="eyebrow">WORK TIMER</p><h2>{order?.customerName || '作業詳細'}</h2></>}{embedded && <h3>作業タイマー</h3>}<p className="muted">タイマーを完了すると、工程別の時間と人数がオーダー詳細に反映されます。制作実績は別に記録してください。</p>
    <strong>製版</strong><div className="work-clock">{prettyTime(ms)}<small>{session.status === 'paused' ? '中断中' : '計測中'}</small></div><div className="work-control"><button className="button" onClick={() => onSend({ type: session.status === 'running' ? 'session.pause' : 'session.resume', sessionId: session.id })}>{session.status === 'running' ? '⏸ 作業を中断' : '▶ 再開'}</button><span>作業スタッフ {session.people} 人</span></div>
    <div className="work-phase"><Field label="製版時間を手入力（分・中断中に保存）"><input type="number" min="0" step="0.001" placeholder={(ms / 60000).toFixed(3)} value={manualMinutes.plate ?? ''} onChange={(e) => setManualMinutes((current) => ({ ...current, plate: e.target.value }))} /></Field><button className="button" disabled={session.status !== 'paused' || manualMinutes.plate === undefined || manualMinutes.plate === ''} onClick={async () => { if (await onSend({ type: 'session.plate.set', sessionId: session.id, minutes: manualMinutes.plate }, { notice: '製版時間を保存しました' })) setManualMinutes((current) => ({ ...current, plate: '' })); }}>製版時間を保存</button></div>
    {phases.map(([phase, label]) => {
      const timer = session.phaseTimers?.[phase];
      const elapsed = (timer?.elapsedMs || 0) + (timer?.startedAt == null ? 0 : Math.max(0, clock - timer.startedAt));
      return <section className="work-phase" key={phase}><strong>{label}</strong><span>計測: {prettyTime(elapsed)}</span><button className="button" onClick={() => onSend({ type: timer?.startedAt == null ? 'session.phase.start' : 'session.phase.pause', sessionId: session.id, phase })}>{timer?.startedAt == null ? '▶ 計測開始・再開' : '⏸ 作業を中断'}</button><Field label="作業時間を手入力（分）"><input type="number" min="0" step="0.001" placeholder={(elapsed / 60000).toFixed(3)} value={manualMinutes[phase] ?? ''} onChange={(e) => setManualMinutes((current) => ({ ...current, [phase]: e.target.value }))} /></Field><button className="button" disabled={manualMinutes[phase] === undefined || manualMinutes[phase] === ''} onClick={async () => { if (await onSend({ type: 'session.phase.set', sessionId: session.id, phase, minutes: manualMinutes[phase] }, { notice: `${label}の作業時間を保存しました` })) setManualMinutes((current) => ({ ...current, [phase]: '' })); }}>入力時間を保存</button></section>;
    })}
    <section className="assist-control"><strong>職員補助</strong><span>計測: {prettyTime(assistanceDuration(session, clock))}</span>{!assisting && <Field label="補助した職員の人数"><input type="number" min="1" max="6" value={assistancePeople} onChange={(e) => setAssistancePeople(e.target.value)} /></Field>}<button className="button" disabled={session.status !== 'running' && !assisting} onClick={() => onSend({ type: assisting ? 'session.assist.stop' : 'session.assist.start', sessionId: session.id, people: assistancePeople })}>{assisting ? '⏸ 作業を中断' : '職員補助を開始'}</button></section>
    <div className="modal-actions"><button className="button" onClick={onClose}>閉じる</button><button className="button primary" disabled={Object.values(manualMinutes).some((value) => value !== '')} onClick={async () => { if (await onSend({ type: 'session.finish', sessionId: session.id }, { notice: '作業時間と人数を詳細画面に反映しました' })) onClose(); }}>作業を完了</button></div></>;
}
function CreateRecord({ order, onClose, onSave }) {
  const [count, setCount] = useState(() => (order?.progressAdjustment > 0 ? String(order.progressAdjustment) : ''));
  const [memo, setMemo] = useState('');
  const input = order?.orderInput || order?.estimate?.input;
  const plateOnly = isPlateOnly(order);
  const unit = orderUnit(order);
  const maxCount = Number(plateOnly ? input?.plates : input?.quantity) || undefined;
  const keys = plateOnly ? ['plateMinutes'] : ['plateMinutes', 'adjustmentMinutes', 'printMinutes', 'pressMinutes'];
  const validTimes = keys.every((key) => {
    if (input?.[key] === '' || input?.[key] == null) return true;
    const value = Number(input[key]);
    return Number.isFinite(value) && value >= 0;
  });
  const totalMinutes = validTimes ? keys.reduce((sum, key) => sum + (input?.[key] === '' || input?.[key] == null ? 0 : Number(input[key])), 0) : 0;
  const validPeople = input?.workers !== '' && input?.workers != null && Number.isInteger(Number(input.workers)) && Number(input.workers) >= 1 && Number(input.workers) <= 6;
  const validOrder = plateOnly ? Number(input?.plates) >= 1 : Boolean((input?.bodyLines?.length || input?.bodyId) && Number(input?.quantity) >= 1 && Number(input?.colors) >= 1 && Number(input?.locations) >= 1 && input?.plates !== '' && input?.plates != null && Number.isInteger(Number(input.plates)) && Number(input.plates) >= 0);
  return <><p className="eyebrow">WORK LOG</p><h2>制作実績を記録する</h2><p className="muted">オーダー詳細に保存された注文内容と作業時間・人員を使います。</p><div className="summary-row"><span>注文内容</span><b>{validOrder ? `${plateOnly ? input.plates : input.quantity}${unit} · ${order.customerName}` : '未入力'}</b></div><div className="summary-row"><span>作業時間</span><b>{validTimes ? `${totalMinutes.toFixed(1)}分` : '未入力'}</b></div><div className="summary-row"><span>作業スタッフ</span><b>{validPeople ? `${input.workers}人` : '未入力'}</b></div>{(!validOrder || !validTimes || !validPeople) && <p className="error-text" role="alert">注文内容、作業スタッフ人数（1〜6人）を詳細画面で入力・保存してください。各工程の作業時間は0分以上で入力できます（未入力は0分）。</p>}{validOrder && validTimes && validPeople && totalMinutes === 0 && <p className="muted" role="status">※ 合計作業時間が 0 分です。時間の入力漏れがなければそのまま記録できます。</p>}<Field label={`完了${unit}数 *`}><NumericInput min={0} max={maxCount} required value={count} onChange={(value) => setCount(value)} /></Field><Field label="メモ"><textarea rows="3" value={memo} onChange={(e) => setMemo(e.target.value)} /></Field><div className="modal-actions"><button className="button" onClick={onClose}>キャンセル</button><button className="button primary" disabled={!validOrder || !validTimes || !validPeople || count === ''} onClick={() => onSave({ completedQuantity: count, memo })}>記録する</button></div></>;
}
function RecordEditor({ session, order, onClose, onSave }) {
  const [count, setCount] = useState(session?.completedQuantity ?? 0);
  const [hours, setHours] = useState(session ? (sessionDuration(session) / 3_600_000).toFixed(1) : 0);
  const [people, setPeople] = useState(session?.people ?? 1);
  const [staffHelp, setStaffHelp] = useState(session?.staffHelp ?? false);
  const [memo, setMemo] = useState(session?.memo ?? '');
  if (!session) return null;
  return <><p className="eyebrow">EDIT WORK LOG</p><h2>制作実績を修正</h2><div className="form-grid"><Field label={isPlateOnly(order) ? '完成版数' : '印刷枚数'}><input type="number" min="0" value={count} onChange={(e) => setCount(e.target.value)} /></Field><Field label="作業時間（h）"><input type="number" min="0" step="0.1" value={hours} onChange={(e) => setHours(e.target.value)} /></Field><Field label="人数"><input type="number" min="1" max="6" value={people} onChange={(e) => setPeople(e.target.value)} /></Field></div><label className="checkbox"><input type="checkbox" checked={staffHelp} onChange={(e) => setStaffHelp(e.target.checked)} /> 職員補助あり</label><Field label="メモ"><textarea rows="3" value={memo} onChange={(e) => setMemo(e.target.value)} /></Field><div className="modal-actions"><button className="button" onClick={onClose}>キャンセル</button><button className="button primary" onClick={() => onSave({ completedQuantity: count, durationOverrideMs: Number(hours) * 3_600_000, people, staffHelp, memo })}>修正を保存</button></div></>;
}

function RecordDetail({ session, order, onClose, onReview }) {
  if (!session) return null;
  const duration = sessionDuration(session);
  return <><p className="eyebrow">WORK LOG DETAIL</p><h2>制作実績の詳細</h2><div className="record-detail"><div><span>顧客名</span><strong>{order?.customerName || '削除済みオーダー'}</strong></div><div><span>作業完了日</span><strong>{asDate(session.completedAt)}</strong></div><div><span>{isPlateOnly(order) ? '完成版数' : '印刷枚数'}</span><strong>{session.completedQuantity} {orderUnit(order)}</strong></div><div><span>作業時間</span><strong>{prettyTime(duration)}</strong></div><div><span>作業スタッフ</span><strong>{session.people} 人</strong></div><div><span>職員補助</span><strong>{session.assistanceSegments?.length ? `${(assistanceDuration(session) / 60000).toFixed(1)} 分` : session.staffHelp ? '時間未記録' : 'なし'}</strong></div><div><span>1時間あたり</span><strong>{sheetsPerHour(session.completedQuantity, duration) ?? '—'} {orderUnit(order)}</strong></div><div><span>メモ</span><strong>{session.memo || '—'}</strong></div></div><div className="modal-actions"><button className="button" onClick={onClose}>閉じる</button>{!session.reviewedAt && <button className="button primary" onClick={onReview}>確認済みにする</button>}</div></>;
}
