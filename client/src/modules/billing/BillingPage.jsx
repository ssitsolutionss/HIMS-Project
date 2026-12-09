import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import WindowFrame from '../../components/WindowFrame';
import FinalBillPanel from './FinalBillPanel';
import BillingSearchReportsPanel from './BillingSearchReportsPanel';
import BillingReceiptPanel from './BillingReceiptPanel';
import BillingAdvicePanel from './BillingAdvicePanel';
import BillingReceiptManagementPanel from './BillingReceiptManagementPanel';
import BillingUtilityModal from './BillingUtilityModal';

export default function BillingPage() {
  const navigate = useNavigate();
  const [activeModule, setActiveModule] = useState('final_bill');
  const [loadedBillNo, setLoadedBillNo] = useState('');
  const [utilityOpen, setUtilityOpen] = useState(false);
  const [selectedAdvice, setSelectedAdvice] = useState(null);

  const openBillFromSearch = (billNo) => {
    setLoadedBillNo(billNo);
    setActiveModule('final_bill');
  };

  return (
    <div className="hims-shell">
      <div className="hims-topbar">
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" onClick={() => setActiveModule('procedure_new')} className="menu-btn">
            <i className="fa-solid fa-file-pen" /> Procedure Receipt
          </button>
          <button type="button" onClick={() => setActiveModule('procedure_advice')} className="menu-btn">
            <i className="fa-solid fa-list-check" /> Procedure Advice
          </button>
          <button type="button" onClick={() => setActiveModule('procedure_update')} className="menu-btn">Update Procedure</button>
          <button type="button" onClick={() => setActiveModule('procedure_refund')} className="menu-btn">Refund Procedure</button>
          <button type="button" onClick={() => setActiveModule('investigation_new')} className="menu-btn">
            <i className="fa-solid fa-file-invoice-dollar" /> Investigation Receipt
          </button>
          <button type="button" onClick={() => setActiveModule('investigation_advice')} className="menu-btn">
            <i className="fa-solid fa-flask" /> Investigation Advice
          </button>
          <button type="button" onClick={() => setActiveModule('investigation_duplicate')} className="menu-btn">Duplicate Investigation</button>
          <button type="button" onClick={() => setActiveModule('investigation_update')} className="menu-btn">Update Investigation</button>
          <button type="button" onClick={() => setActiveModule('investigation_refund')} className="menu-btn">Refund Investigation</button>
          <button type="button" onClick={() => setActiveModule('final_bill')} className="menu-btn">
            <i className="fa-solid fa-file-signature" /> Final Bill
          </button>
          <button type="button" onClick={() => setActiveModule('search')} className="menu-btn">
            <i className="fa-solid fa-binoculars" /> Search
          </button>
          <button type="button" onClick={() => setActiveModule('reports')} className="menu-btn">
            <i className="fa-solid fa-chart-pie" /> Report
          </button>
          <button type="button" onClick={() => setUtilityOpen(true)} className="menu-btn">
            <i className="fa-solid fa-wrench" /> Utility
          </button>
        </div>

        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          style={{ background: '#dc2626', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 12px', cursor: 'pointer', fontWeight: 700 }}
        >
          <i className="fa-solid fa-xmark" /> Exit
        </button>
      </div>

      <div className="hims-workspace">
        {activeModule === 'final_bill' && (
          <WindowFrame title="Hospital Final Bill & IPD / OPD Settlement" iconClass="fa-solid fa-file-signature">
            <FinalBillPanel initialBillNo={loadedBillNo} />
          </WindowFrame>
        )}
        {(activeModule === 'search' || activeModule === 'reports') && (
          <WindowFrame title="Billing Search & 15 Financial Reports" iconClass="fa-solid fa-binoculars">
            <BillingSearchReportsPanel initialPane={activeModule === 'reports' ? 'reports' : 'search'} onOpenBill={openBillFromSearch} />
          </WindowFrame>
        )}
        {(activeModule === 'procedure_new' || activeModule === 'investigation_new') && (
          <WindowFrame
            title={activeModule === 'investigation_new' ? 'Investigation — New Receipt' : 'Procedure Billing — New Receipt'}
            iconClass="fa-solid fa-receipt"
          >
            <BillingReceiptPanel mode={activeModule} initialAdvice={selectedAdvice} onReceiptSaved={() => setSelectedAdvice(null)} />
          </WindowFrame>
        )}
        {(activeModule === 'procedure_advice' || activeModule === 'investigation_advice') && (
          <WindowFrame title={activeModule === 'investigation_advice' ? 'Investigation Advice' : 'Procedure Advice'} iconClass="fa-solid fa-list-check">
            <BillingAdvicePanel
              type={activeModule === 'investigation_advice' ? 'investigation' : 'procedure'}
              onSelectAdvice={(advice) => {
                setSelectedAdvice(advice);
                setActiveModule(activeModule === 'investigation_advice' ? 'investigation_new' : 'procedure_new');
              }}
            />
          </WindowFrame>
        )}
        {['procedure_update', 'procedure_refund', 'investigation_duplicate', 'investigation_update', 'investigation_refund'].includes(activeModule) && (
          <WindowFrame title={activeModule.replace('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())} iconClass="fa-solid fa-receipt">
            <BillingReceiptManagementPanel mode={activeModule} />
          </WindowFrame>
        )}
      </div>

      <BillingUtilityModal open={utilityOpen} onClose={() => setUtilityOpen(false)} />

      <div className="hims-statusbar">
        <span>Billing Management System — React Module</span>
        <span>MGU Hospital HIMS</span>
      </div>
    </div>
  );
}
