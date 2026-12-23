import { Outlet } from "react-router-dom";
import Sidebar from "./Sidebar";
import { useLocation } from "react-router-dom";

export default function DashboardLayout() {
  const { pathname } = useLocation();
  const isMyTripsPage = pathname === "/home" || pathname === "/home/my-trips";
  const isTripDetailsPage = /\/trip-details\/[^/]+(?:\/[^/]+)?$/.test(pathname);
  const usesTripPlanLayout = isMyTripsPage || isTripDetailsPage;

  return (
    <div className={usesTripPlanLayout ? "min-h-screen" : "min-h-screen bg-gray-100"}>
      {!usesTripPlanLayout && (
        <div className="fixed left-0 top-0 h-screen w-64">
          <Sidebar />
        </div>
      )}
      <main className={usesTripPlanLayout ? "min-h-screen" : "ml-64 h-screen overflow-y-auto p-2"}>
        <Outlet />
      </main>
    </div>
  );
}