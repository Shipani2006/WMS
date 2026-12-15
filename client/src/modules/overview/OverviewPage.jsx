/**
 * Dashboard (sidebar tab 1): WMS and WMS Trans on one page.
 * Each half loads on its own, so one failing never hides the other. A role only sees the
 * halves it may open (godown users: WMS only, scoped to their godown by the API).
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Boxes, ClipboardList, Scale, TriangleAlert, Truck, Warehouse } from 'lucide-react';
import { Alert, Card, Loader, PageHeader, StatCard } from '../../components/ui-kit';
import { ROLES } from '../../config/roles';
import { useAuth } from '../../context/AuthContext';
import { getErrorMessage } from '../../services/api';
import { dashboardService } from '../dashboard/services/dashboardService';
import { kg, money, wmsService } from '../wms/services/wmsService';
import './OverviewPage.css';

const WMS_ROLES = [ROLES.ADMIN, ROLES.HEAD, ROLES.SUPERVISOR, ROLES.GODOWN];
const TRANS_ROLES = [ROLES.ADMIN, ROLES.MD];
const IN_TYPES = ['GP', 'VP', 'IP'];

function WmsHalf() {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    Promise.all([wmsService.summary(), wmsService.stock(), wmsService.listTxns({ flagged: '1' })])
      .then(([summary, stock, flagged]) => setState({ summary, stock, flagged }))
      .catch((e) => setState({ error: getErrorMessage(e, "Couldn't load WMS figures.") }));
  }, []);
  if (state.loading) return <Loader label="Loading WMS" />;
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;

  const t = { inKg: 0, outKg: 0, inAmt: 0, outAmt: 0 };
  state.summary.byGodown.forEach((r) => {
    const k = IN_TYPES.includes(r.type) ? 'in' : 'out';
    t[`${k}Kg`] += r.kg; t[`${k}Amt`] += r.amount;
  });
  const stockKg = state.stock.reduce((s, r) => s + Math.max(0, r.kg), 0);
  const topStock = [...state.stock].sort((a, b) => b.kg - a.kg).slice(0, 5);
  return (
    <>
      <div className="overview__stats">
        <StatCard label="Inward (kg)" value={kg(t.inKg)} icon={Warehouse} tone="success" />
        <StatCard label="Outward (kg)" value={kg(t.outKg)} icon={Truck} tone="primary" />
        <StatCard label="Stock on hand (kg)" value={kg(stockKg)} icon={Boxes} tone="warning" />
        <StatCard label="Weight differences" value={state.flagged.length} icon={TriangleAlert} tone={state.flagged.length ? 'danger' : 'success'} />
      </div>
      <p className="overview__note">Purchases {money(t.inAmt)} | Sales {money(t.outAmt)}</p>
      {topStock.length > 0 && (
        <Card title="Largest stock">
          <ul className="overview__list">
            {topStock.map((r) => <li key={`${r.godownId}-${r.code}`}><span>{r.godown} - {r.name}</span><strong>{kg(r.kg)} kg</strong></li>)}
          </ul>
        </Card>
      )}
    </>
  );
}

function TransHalf() {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    dashboardService.get().then((data) => setState({ data })).catch((e) => setState({ error: getErrorMessage(e, "Couldn't load transport figures.") }));
  }, []);
  if (state.loading) return <Loader label="Loading WMS Trans" />;
  if (state.error) return <Alert tone="danger">{state.error}</Alert>;
  const { kpis, settlement, period } = state.data;
  return (
    <>
      <div className="overview__stats">
        <StatCard label="Requirements" value={kpis.requirements} icon={ClipboardList} tone="primary" />
        <StatCard label="In transit" value={kpis.inTransit} icon={Truck} tone="warning" />
        <StatCard label="Delivered" value={kpis.delivered} icon={Truck} tone="success" />
        <StatCard label="Delayed" value={kpis.delayed} icon={TriangleAlert} tone={kpis.delayed ? 'danger' : 'success'} />
      </div>
      {settlement && <p className="overview__note">{period.label}: outstanding to transporters {money(settlement.outstanding)}</p>}
    </>
  );
}

export default function OverviewPage() {
  const { user } = useAuth();
  const showWms = WMS_ROLES.includes(user?.role);
  const showTrans = TRANS_ROLES.includes(user?.role);
  return (
    <div className="overview">
      <PageHeader title="Dashboard" subtitle="WMS and WMS Trans at a glance" />
      {showWms && (
        <section className="overview__section">
          <h2 className="overview__title"><Scale size={18} aria-hidden="true" /> WMS {user.role === ROLES.GODOWN || user.role === ROLES.SUPERVISOR ? '(your godown)' : ''} <Link to="/wms" className="overview__more">Open WMS</Link></h2>
          <WmsHalf />
        </section>
      )}
      {showTrans && (
        <section className="overview__section">
          <h2 className="overview__title"><Truck size={18} aria-hidden="true" /> WMS Trans <Link to={user.role === ROLES.ADMIN ? '/trans-overview' : '/agent-workflow'} className="overview__more">Open WMS Trans</Link></h2>
          <TransHalf />
        </section>
      )}
    </div>
  );
}
