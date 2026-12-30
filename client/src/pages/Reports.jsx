import { useState } from 'react';
import { endpoint, useData } from '../api';
import { display, label } from '../lib/format';
import { Export, Select, Filters, Loading, Table, Pager } from '../components/Common';
import { Button } from '../components/ui/button';

const reports = {
  daily: 'Daily purchases',
  monthly: 'Monthly purchases',
  history: 'Customer purchase history',
  spending: 'Customer spending',
  earned: 'Loyalty points earned',
  redeemed: 'Loyalty points redeemed',
  outstanding: 'Outstanding loyalty points',
  discounts: 'Loyalty discounts',
  adjustments: 'Manual adjustments',
  reversals: 'Transaction reversals',
  staff: 'Staff transactions'
};
const segments = {
  spending: 'Top spending customers',
  frequent: 'Frequent customers',
  recent: 'New in the last 30 days',
  inactive: 'Inactive accounts',
  balance: 'Highest point balances',
  eligible: 'Eligible for redemption',
  birthdays: 'Birthdays in the next 30 days'
};

export default function Reports({ openProfile }) {
  const [insight, setInsight] = useState(false);
  const [type, setType] = useState('daily');
  const [filters, setFilters] = useState({});
  const [page, setPage] = useState(1);
  const change = (patch) => {
    setFilters({ ...filters, ...patch });
    setPage(1);
  };
  const state = useData(
    insight
      ? 'insights/' + type
      : endpoint('reports/' + type, {
          ...filters,
          customer: filters.customer?.id,
          operator: type === 'outstanding' ? null : filters.operator
        })
  );
  const options = insight ? segments : reports;
  const data = state.data;
  const title = options[type];
  return (
    <div className="space-y-5">
      <div className="flex gap-2">
        {['Reports', 'Customer insights'].map((name, i) => (
          <Button
            key={name}
            variant={Boolean(i) === insight ? 'default' : 'outline'}
            onClick={() => {
              setInsight(Boolean(i));
              setPage(1);
              setType(i ? 'spending' : 'daily');
            }}
          >
            {name}
          </Button>
        ))}
      </div>
      <section className="card">
        <div className="filters">
          <Select
            title={insight ? 'Customer group' : 'Report'}
            value={type}
            onChange={(v) => {
              setType(v);
              setPage(1);
            }}
            options={options}
          />
          {!insight && (
            <>
              <Filters filters={filters} admin operator={type !== 'outstanding'} change={change} />
              <Button
                variant="ghost"
                onClick={() => {
                  setFilters({});
                  setPage(1);
                }}
              >
                Reset filters
              </Button>
            </>
          )}
        </div>
      </section>
      {!data ? (
        <Loading state={state} />
      ) : (
        <>
          {data.summary && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
              {Object.entries(data.summary).map(([k, v]) => (
                <div className="panel p-4" key={k}>
                  <p className="sub">{label(k)}</p>
                  <b className="mt-1 block">{display(k, v)}</b>
                </div>
              ))}
            </div>
          )}
          <section className="panel">
            <div className="bar">
              <div>
                <h2>{title}</h2>
                <p className="sub">
                  {data.rows.length} {data.rows.length === 1 ? 'record' : 'records'} ·{' '}
                  {insight
                    ? 'Current customer data'
                    : type === 'reversals'
                      ? 'By reversal date and reversing operator'
                      : type === 'outstanding'
                        ? 'Balance at the end of the selected period'
                        : type === 'adjustments'
                          ? 'Signed changes'
                          : 'Completed purchases only'}
                </p>
              </div>
              <Export rows={data.rows} summary={data.summary} title={title} />
            </div>
            <Table
              rows={data.rows.slice((page - 1) * 25, page * 25)}
              onView={insight ? openProfile : null}
              action="Profile"
              columns={
                insight
                  ? [
                      'name',
                      'customer_code',
                      'phone',
                      ...(type === 'birthdays' ? ['next_birthday'] : []),
                      'point_balance',
                      'net',
                      'frequency',
                      'last_purchase',
                      'created_at'
                    ]
                  : undefined
              }
              titles={insight ? { created_at: 'Registered' } : {}}
            />
            <Pager total={data.rows.length} page={page} change={setPage} />
          </section>
        </>
      )}
    </div>
  );
}
