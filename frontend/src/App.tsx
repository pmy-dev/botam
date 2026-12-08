import { Link, Navigate, Route, Routes } from "react-router-dom";
import AdminLayout from "./admin/AdminLayout";
import Dashboard from "./admin/Dashboard";
import MapControl from "./admin/MapControl";
import Reports from "./admin/Reports";
import ReportDetail from "./admin/ReportDetail";
import AiResults from "./admin/AiResults";
import Risk from "./admin/Risk";
import Response from "./admin/Response";
import Tasks from "./admin/Tasks";
import TaskDetail from "./admin/TaskDetail";
import HistoryPage from "./admin/HistoryPage";
import Busan from "./admin/Busan";
import Login from "./admin/Login";
import Security from "./admin/Security";
import ClusterList from "./admin/ClusterList";
import ClusterDetail from "./admin/ClusterDetail";
import Simulation from "./admin/Simulation";
import Automation from "./admin/Automation";
import Policy, { PolicyActions, PolicyFinding, PolicyPrint } from "./admin/Policy";
import Performance, { PerformanceDetail } from "./admin/Performance";
import SimRuns, { SimRunDetail } from "./admin/SimRuns";
import CitizenLayout from "./citizen/CitizenLayout";
import CitizenHome from "./citizen/Home";
import NewReport from "./citizen/NewReport";
import Done from "./citizen/Done";
import Lookup from "./citizen/Lookup";
import CitizenStats from "./citizen/Stats";
import CitizenIssue from "./citizen/Issue";
import CitizenJoin from "./citizen/Join";
import CitizenLogin from "./citizen/Login";
import CitizenMe from "./citizen/Me";
import CitizenReward from "./citizen/Reward";

function Landing() {
  return (
    <div className="grid min-h-full place-items-center bg-navy-900 p-8 text-white">
      <div className="text-center">
        <img src="/icon.svg" className="mx-auto h-16 w-16" alt="" />
        <h1 className="mt-4 text-3xl font-extrabold tracking-tight">보탬</h1>
        <p className="mt-2 text-navy-100">시민 신고 연결 분석 기반 잠재 도시문제 조기발견 서비스</p>
        <div className="mt-8 flex justify-center gap-3">
          <Link to="/citizen" className="btn bg-signal-400 text-navy-900">시민 신고 앱</Link>
          <Link to="/admin" className="btn bg-white/10 text-white ring-1 ring-white/20">관리자 대시보드</Link>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/admin/login" element={<Login />} />
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="map" element={<MapControl />} />
        <Route path="reports" element={<Reports />} />
        <Route path="reports/:id" element={<ReportDetail />} />
        <Route path="ai" element={<AiResults />} />
        <Route path="risk" element={<Risk />} />
        <Route path="response" element={<Response />} />
        <Route path="tasks" element={<Tasks />} />
        <Route path="tasks/:id" element={<TaskDetail />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="clusters" element={<ClusterList />} />
        <Route path="clusters/:id" element={<ClusterDetail />} />
        <Route path="busan" element={<Busan />} />
        <Route path="security" element={<Security />} />
        <Route path="simulation" element={<Simulation />} />
        <Route path="automation" element={<Automation />} />
        <Route path="precheck" element={<Navigate to="/admin/simulation" replace />} />
        <Route path="policy" element={<Policy />} />
        <Route path="policy/finding/:idx" element={<PolicyFinding />} />
        <Route path="policy/actions" element={<PolicyActions />} />
        <Route path="policy/print" element={<PolicyPrint />} />
        <Route path="kpi" element={<Performance />} />
        <Route path="kpi/:key" element={<PerformanceDetail />} />
        <Route path="simulation/runs" element={<SimRuns />} />
        <Route path="simulation/runs/:id" element={<SimRunDetail />} />
      </Route>
      <Route path="/citizen" element={<CitizenLayout />}>
        <Route index element={<CitizenHome />} />
        <Route path="new" element={<NewReport />} />
        <Route path="done" element={<Done />} />
        <Route path="lookup" element={<Lookup />} />
        <Route path="stats/:tab?" element={<CitizenStats />} />
        <Route path="issues/:id" element={<CitizenIssue />} />
        <Route path="join" element={<CitizenJoin />} />
        <Route path="login" element={<CitizenLogin />} />
        <Route path="me" element={<CitizenMe />} />
        <Route path="reward" element={<CitizenReward />} />
      </Route>
      <Route path="*" element={<Navigate to="/" />} />
    </Routes>
  );
}
