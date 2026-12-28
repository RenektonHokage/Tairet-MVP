import Notifications from "./components/layout/Notifications";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClientProvider } from "@tanstack/react-query";
import { Suspense } from "react";
import { RouteSurface, RouteProgress } from "./components/layout/RouteLoading";
import { lazyPage } from "./components/layout/routeProgress";
import { HashRouter, Navigate, Routes, Route } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { CartProvider } from "@/context/CartContext";
import { AuthProvider } from "@/context/AuthContext";
import PublicDock from "./components/layout/PublicDock";
import PublicDocument from "./components/layout/PublicDocument";
import ScrollToTop from "./components/ScrollToTop";
import AnalyticsRouteCoordinator from "./components/prelaunch/AnalyticsRouteCoordinator";
import { linkedPaths, withdrawnAsuncionBars } from "./components/prelaunch/publicPaths";
import type { InquiryPath } from "./components/prelaunch/LinkedPages";
import { prepareGuidePoster } from "./components/yearEnd/artworkPoster";

import { publicQueryClient } from "@/lib/publicQueryClient";

const Index = lazyPage(() => import("./pages/Index"));
const LinkedPage = lazyPage(() => import("./components/prelaunch/LinkedPage"));
const InquiryPage = lazyPage(() => import("./components/prelaunch/LinkedPages"));
const YearEndGuide = lazyPage(() => {
  prepareGuidePoster();
  return import("./components/yearEnd/guide/YearEndGuide");
});
const HolidayProfile = lazyPage(() => import("./components/yearEnd/guide/HolidayProfile"));
const YearEndCampaign = lazyPage(() => import("./components/yearEnd/YearEndCampaign"));
const HalloweenArchive = lazyPage(() => import("./components/halloweenPost/HalloweenArchive"));
const NotFound = lazyPage(() => import("./pages/NotFound"));
const ZonaCiudadDelEste = lazyPage(() => import("./pages/zona/CiudadDelEste"));
const SimpleInfoPage = lazyPage(() => import("./pages/SimpleInfoPage"));
const PublicaTuLocal = lazyPage(() => import("./pages/para-locales/PublicaTuLocal"));
const WizardSolicitud = lazyPage(() => import("./pages/para-locales/WizardSolicitud"));
const QueEsTairet = lazyPage(() => import("./pages/info/QueEsTairet"));
const ComoFunciona = lazyPage(() => import("./pages/info/ComoFunciona"));
const FAQ = lazyPage(() => import("./pages/info/FAQ"));
const TerminosCondiciones = lazyPage(() => import("./pages/info/TerminosCondiciones"));
const PoliticaPrivacidad = lazyPage(() => import("./pages/info/PoliticaPrivacidad"));
const Cookies = lazyPage(() => import("./pages/info/Cookies"));
const ClubProfile = lazyPage(() => import("./pages/ClubProfile"));
const BarProfile = lazyPage(() => import("./pages/BarProfile"));
const EventProfile = lazyPage(() => import("./pages/EventProfile"));
const AllBars = lazyPage(() => import("./pages/AllBars"));
const AllClubs = lazyPage(() => import("./pages/AllClubs"));
const Explorar = lazyPage(() => import("./pages/Explorar"));
const AllReviews = lazyPage(() => import("./pages/AllReviews"));
const Login = lazyPage(() => import("./pages/auth/Login"));
const Informacion = lazyPage(() => import("./pages/Informacion"));
const Eventos = lazyPage(() => import("./pages/Eventos"));
const Zonas = lazyPage(() => import("./pages/Zonas"));
const Rooftop = lazyPage(() => import("./pages/experiencias/Rooftop"));
const AfterOffice = lazyPage(() => import("./pages/experiencias/AfterOffice"));
const Promociones = lazyPage(() => import("./pages/experiencias/Promociones"));
const AccessPaymentStatus = lazyPage(() => import("./pages/AccessPaymentStatus"));
const AccessCheckinLanding = lazyPage(() => import("./pages/AccessCheckinLanding"));
const PurchaseConfirmation = lazyPage(() => import("./pages/PurchaseConfirmation"));
const ReservaForm = lazyPage(() => import("./pages/ReservaForm"));

function isInquiryPath(path: typeof linkedPaths[number]): path is InquiryPath {
  return path === "/contacto" || path.startsWith("/para-locales/");
}

const App = () => (
  <QueryClientProvider client={publicQueryClient}>
    <ThemeProvider attribute="class" defaultTheme="dark" storageKey="tairet-theme">
      <CartProvider>
        <AuthProvider>
          <TooltipProvider>
          <HashRouter future={{ v7_startTransition: true }}>
          <PublicDocument>
          <Notifications />
          <ScrollToTop />
          <Suspense fallback={null}>
            <RouteSurface>
            <AnalyticsRouteCoordinator />
            <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/inicio" element={<Index />} />
            {linkedPaths.map(path => <Route key={path} path={path} element={
              isInquiryPath(path) ? <InquiryPage path={path} /> : <LinkedPage path={path} />
            } />)}
            <Route path="/fin-de-ano/guia" element={<YearEndGuide />} />
            <Route path="/fin-de-ano/fiesta/:slug" element={<HolidayProfile />} />
            <Route path="/fin-de-ano" element={<YearEndCampaign />} />
            <Route path="/halloween" element={<HalloweenArchive />} />
            <Route path="/halloween/fiesta/:slug" element={<HalloweenArchive />} />
            <Route path="/zona/asuncion" element={<Navigate replace to="/asuncion" />} />
            <Route path="/zona/san-bernardino" element={<Navigate replace to="/san-bernardino" />} />
            <Route path="/zona/ciudad-del-este" element={<ZonaCiudadDelEste />} />
            <Route path="/evento/:eventId" element={<EventProfile />} />
            <Route path="/club/:clubId" element={<ClubProfile />} />
            {withdrawnAsuncionBars.flatMap(slug => ["bar", "reservar"].map(prefix =>
              <Route key={prefix + "/" + slug} path={`/${prefix}/${slug}`} element={<Navigate replace to="/asuncion/bares" />} />
            ))}
            <Route path="/bar/:barId" element={<BarProfile />} />
            
            {/* Navigation pages */}
            <Route path="/explorar" element={<Explorar />} />
            <Route path="/eventos" element={<Eventos />} />
            <Route path="/zonas" element={<Zonas />} />
            
            {/* Experience pages */}
            <Route path="/experiencias/rooftop" element={<Rooftop />} />
            <Route path="/experiencias/after-office" element={<AfterOffice />} />
            <Route path="/experiencias/promociones" element={<Promociones />} />
            
            {/* "Ver todo" pages */}
            <Route path="/discotecas" element={<AllClubs />} />
            <Route path="/san-bernardino/bares" element={<AllBars cityOnly />} />
            <Route path="/san-bernardino/discotecas" element={<AllClubs cityOnly />} />
            <Route path="/asuncion/bares" element={<AllBars cityOnly />} />
            <Route path="/asuncion/discotecas" element={<AllClubs cityOnly />} />
            <Route path="/bares" element={<AllBars />} />
            <Route path="/reseñas" element={<AllReviews />} />
            
            {/* Auth & User pages */}
            <Route path="/auth/login" element={<Login />} />
            <Route path="/informacion" element={<Informacion />} />
            <Route path="/payments/access/status" element={<AccessPaymentStatus />} />
            <Route path="/access/checkin/:token" element={<AccessCheckinLanding />} />
            <Route path="/confirmacion-compra" element={<PurchaseConfirmation />} />
            <Route path="/reservar/:barId" element={<ReservaForm />} />
            
            {/* Informational routes */}
            <Route path="/sobre/que-es-tairet" element={<QueEsTairet />} />
            <Route path="/sobre/como-funciona" element={<ComoFunciona />} />
            <Route path="/sobre/preguntas-frecuentes" element={<FAQ />} />
            <Route path="/legal/terminos-condiciones" element={<TerminosCondiciones />} />
            <Route path="/legal/politica-privacidad" element={<PoliticaPrivacidad />} />
            <Route path="/legal/cookies" element={<Cookies />} />
            <Route path="/sobre/:slug" element={<SimpleInfoPage />} />
            <Route path="/locales/:slug" element={<SimpleInfoPage />} />
            <Route path="/legal/:slug" element={<SimpleInfoPage />} />

            {/* Para locales (Mesas) */}
            <Route path="/para-locales/publica-tu-local" element={<PublicaTuLocal />} />
            <Route path="/para-locales/solicitud" element={<WizardSolicitud />} />


            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
            </Routes>
            </RouteSurface>
          </Suspense>
          <RouteProgress />
          <PublicDock />
          </PublicDocument>
        </HashRouter>
          </TooltipProvider>
        </AuthProvider>
      </CartProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
