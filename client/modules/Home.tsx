import React, { useEffect, useState } from 'react';
import { tx } from '@zubaan/shared';

interface HomeSummary {
  toCollect: number;
  deliveriesDue: number;
  itemsAtRisk: number;
}

export const Home: React.FC<{ onNavigate: (mod: string) => void }> = ({ onNavigate }) => {
  const [summary, setSummary] = useState<HomeSummary>({
    toCollect: 0,
    deliveriesDue: 0,
    itemsAtRisk: 0,
  });
  const [commitments, setCommitments] = useState<any[]>([]);

  useEffect(() => {
    fetch('/api/commitments')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setCommitments(data.slice(0, 5));
          const totalBal = data.reduce((acc, c) => acc + (c.balance || 0), 0);
          setSummary((s) => ({ ...s, toCollect: totalBal, deliveriesDue: data.length }));
        }
      })
      .catch(() => {});

    fetch('/api/risk')
      .then((r) => r.json())
      .then((risks) => {
        if (Array.isArray(risks)) {
          setSummary((s) => ({ ...s, itemsAtRisk: risks.length }));
        }
      })
      .catch(() => {});
  }, []);

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {/* Real-data summary cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#16213e] border border-[#0f3460] p-4 rounded-xl">
          <span className="text-xs text-gray-400 uppercase font-medium">{tx("Baaqi Paisa (To Collect)")}</span>
          <h3 className="text-3xl font-black text-amber-400 mt-1">₹{summary.toCollect}</h3>
          <p className="text-xs text-gray-500 mt-2">{tx("Sab commitments ka kul balance")}</p>
        </div>

        <div className="bg-[#16213e] border border-[#0f3460] p-4 rounded-xl">
          <span className="text-xs text-gray-400 uppercase font-medium">{tx("Deliveries Due")}</span>
          <h3 className="text-3xl font-black text-white mt-1">{summary.deliveriesDue}</h3>
          <p className="text-xs text-gray-500 mt-2">{tx("Active pending orders")}</p>
        </div>

        <div className="bg-[#16213e] border border-[#0f3460] p-4 rounded-xl">
          <span className="text-xs text-gray-400 uppercase font-medium">{tx("Items At Risk (Anumaan)")}</span>
          <h3 className="text-3xl font-black text-[#e94560] mt-1">{summary.itemsAtRisk}</h3>
          <p className="text-xs text-gray-500 mt-2">{tx("Parts delay ya high load ki wajah se")}</p>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="bg-[#16213e] border border-[#0f3460] rounded-xl p-5">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-base font-bold text-white">{tx("Recent Customer Commitments")}</h2>
          <button
            onClick={() => onNavigate('promise-ledger')}
            data-voice="home-open-row"
            className="text-xs text-[#e94560] hover:underline"
          >
            {tx("Sabhi Dekhein →")}
          </button>
        </div>

        {commitments.length === 0 ? (
          <p className="text-sm text-gray-400 py-4 text-center">{tx("Abhi tak koi commitment nahi hai.")}</p>
        ) : (
          <div className="divide-y divide-[#0f3460]">
            {commitments.map((c) => (
              <div key={c.id} className="py-3 flex justify-between items-center text-sm">
                <div>
                  <span className="font-semibold text-white">{c.customer_name}</span>
                  <span className="text-xs text-gray-400 block">{c.item || 'Order'}</span>
                </div>
                <div className="text-right">
                  <span className="font-bold text-gray-200 block">{tx("Total: ₹")}{c.total_amount}</span>
                  <span className="text-xs text-amber-400 font-medium">{tx("Baaqi: ₹")}{c.balance}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
