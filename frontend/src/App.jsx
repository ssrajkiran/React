import { Routes, Route, useLocation, Outlet } from "react-router-dom";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import ProtectedRoute from "./components/ProtectedRoute";
import RouteLoader from "./components/layout/RouteLoader";

import Login from "./pages/Auth/Login";
import Register from "./pages/Auth/Register";
import Employee from "./pages/Dashboard/Employeedashboard";
import Admin from "./pages/Dashboard/AdminDashboard";
import MainDashboard from "./pages/Dashboard/MainDashboard";
import TimesheetDashboard from "./pages/Dashboard/TimesheetDashboard";
import Leaves from "./pages/Form/leaves.jsx";
import AdminLeaves from "./pages/Form/adminleaves.jsx";
import Profile from "./pages/profile.jsx";
import User from "./pages/User/userlist.jsx";
import Report from "./pages/Report/report.jsx";
import CreateUser from "./pages/User/createuser.jsx";
import Holiday from "./pages/Holiday/holiday.jsx";
import TaskList from "./pages/Task/tasklist.jsx";
import TaskReport from "./pages/Task/taskreport.jsx";
import AISummary from "./pages/AI/AISummary";
import ProjectReport from "./pages/Report/ProjectReport.jsx";

import Todo from "./pages/Todo/Todo.jsx";
import EmployeeTimesheet from "./pages/Timesheet/EmployeeTimesheetList.jsx";
import AdminTimesheet from "./pages/Timesheet/AdminTimesheetList.jsx";
import Roles from "./pages/Roles/Roles.jsx";
import DynamicPage from "./pages/Dynamic/DynamicPage.jsx";
import IntercomList from "./pages/Intercom/IntercomList.jsx";
import Settings from "./pages/Settings/Settings.jsx";
import CompanyList from "./pages/Company/CompanyList.jsx";
import ProjectList from "./pages/Project/ProjectList.jsx";
import ProjectDetailPage from "./pages/Detail/ProjectDetailPage.jsx";
import ModuleDetailPage from "./pages/Detail/ModuleDetailPage.jsx";
import UserDetailPage from "./pages/Detail/UserDetailPage.jsx";
import TimesheetDetailPage from "./pages/Detail/TimesheetDetailPage.jsx";


export default function App() {
  const location = useLocation(); // ✅ ADD THIS

  return (
    <>
      <ToastContainer
        position="top-right"
        autoClose={3000}
        hideProgressBar={false}
        newestOnTop={false}
        closeOnClick
        pauseOnFocusLoss
        draggable
        pauseOnHover
      />

      {/* ✅ KEY FIX HERE */}
      <RouteLoader />
      <Routes location={location} key={location.pathname}>
        <Route path="/" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route element={<ProtectedRoute><Outlet /></ProtectedRoute>}>
          <Route path="/employee" element={<MainDashboard />} />
          <Route path="/admin" element={<MainDashboard />} />
          <Route path="/employee/main-dashboard" element={<MainDashboard />} />
          <Route path="/admin/main-dashboard" element={<MainDashboard />} />
          <Route path="/employee/leave-dashboard" element={<Employee />} />
          <Route path="/admin/leave-dashboard" element={<Admin />} />
          <Route path="/employee/timesheet-dashboard" element={<TimesheetDashboard />} />
          <Route path="/admin/timesheet-dashboard" element={<TimesheetDashboard />} />
          <Route path="/employee/leaves" element={<Leaves />} />
          <Route path="/admin/leaves" element={<AdminLeaves />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/employee/timesheet" element={<EmployeeTimesheet />} />
          <Route path="/admin/timesheet" element={<AdminTimesheet />} />
          <Route path="/employee/report" element={<Report />} />
          <Route path="/reports" element={<ProjectReport />} />
          <Route path="/employee/userslist" element={<User />} />
          <Route path="/admin/users/create" element={<CreateUser />} />
          <Route path="/holidays" element={<Holiday />} />
          <Route path="/tasks" element={<TaskList />} />
          <Route path="/admin/ai-summary" element={<AISummary />} />
          <Route path="/tasks/report" element={<TaskReport />} />
          <Route path="/admin/roles" element={<Roles />} />
          <Route path="/admin/dynamic/:module" element={<DynamicPage />} />
          <Route path="/todo" element={<Todo />} />
          <Route path="/intercom" element={<IntercomList />} />
          <Route path="/employee/intercom" element={<IntercomList />} />
          <Route path="/admin/intercom" element={<IntercomList />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/setup/companies" element={<CompanyList />} />
          <Route path="/projects" element={<ProjectList />} />
          <Route path="/admin/projects/:id" element={<ProjectDetailPage />} />
          <Route path="/admin/modules/:id" element={<ModuleDetailPage />} />
          <Route path="/admin/users/:id" element={<UserDetailPage />} />
          <Route path="/admin/timesheet/:id" element={<TimesheetDetailPage />} />
        </Route>
      </Routes>
    </>
  );
}
