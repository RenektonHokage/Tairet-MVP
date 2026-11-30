import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Suspense, lazy } from "react";
import { HashRouter, Navigate, Routes, Route } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { CartProvider } from "@/context/CartContext";
import { AuthProvider } from "@/context/AuthContext";
import ScrollToTop from "./components/ScrollToTop";
import { linkedPaths } from "./components/prelaunch/publicPaths";

const queryClient = new QueryClient();
const Index = lazy(() => import("./pages/Index"));
const LinkedPage = lazy(() => import("./components/prelaunch/LinkedPage"));
const HalloweenArchive = lazy(() => import("./components/halloweenPost/HalloweenArchive"));
const NotFound = lazy(() => import("./pages/NotFound"));
const ZonaSanBernardino = lazy(() => import("./pages/zona/SanBernardino"));
const ZonaCiudadDelEste = lazy(() => import("./pages/zona/CiudadDelEste"));
const SimpleInfoPage = lazy(() => import("./pages/SimpleInfoPage"));
const PublicaTuLocal = lazy(() => import("./pages/para-locales/PublicaTuLocal"));
const WizardSolicitud = lazy(() => import("./pages/para-locales/WizardSolicitud"));
const QueEsTairet = lazy(() => import("./pages/info/QueEsTairet"));
const ComoFunciona = lazy(() => import("./pages/info/ComoFunciona"));
const FAQ = lazy(() => import("./pages/info/FAQ"));
const TerminosCondiciones = lazy(() => import("./pages/info/TerminosCondiciones"));
const PoliticaPrivacidad = lazy(() => import("./pages/info/PoliticaPrivacidad"));
const Cookies = lazy(() => import("./pages/info/Cookies"));
const ClubProfile = lazy(() => import("./pages/ClubProfile"));
const BarProfile = lazy(() => import("./pages/BarProfile"));
const EventProfile = lazy(() => import("./pages/EventProfile"));
const AllBars = lazy(() => import("./pages/AllBars"));
const AllClubs = lazy(() => import("./pages/AllClubs"));
const Explorar = lazy(() => import("./pages/Explorar"));
const AllReviews = lazy(() => import("./pages/AllReviews"));
const Login = lazy(() => import("./pages/auth/Login"));
const Informacion = lazy(() => import("./pages/Informacion"));
const Eventos = lazy(() => import("./pages/Eventos"));
const Zonas = lazy(() => import("./pages/Zonas"));
const Rooftop = lazy(() => import("./pages/experiencias/Rooftop"));
const AfterOffice = lazy(() => import("./pages/experiencias/AfterOffice"));
const Promociones = lazy(() => import("./pages/experiencias/Promociones"));
const AccessPaymentStatus = lazy(() => import("./pages/AccessPaymentStatus"));
const AccessCheckinLanding = lazy(() => import("./pages/AccessCheckinLanding"));
const PurchaseConfirmation = lazy(() => import("./pages/PurchaseConfirmation"));
const ReservaForm = lazy(() => import("./pages/ReservaForm"));

const RouteFallback = () => (
  <div className="flex min-h-[50vh] items-center justify-center text-sm text-muted-foreground">
    Cargando...
  </div>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider attribute="class" defaultTheme="dark" storageKey="tairet-theme">
      <CartProvider>
        <AuthProvider>
          <TooltipProvider>
          <Toaster />
          <Sonner />
          <HashRouter>
          <ScrollToTop />
          <Suspense fallback={<RouteFallback />}>
            <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/inicio" element={<Index />} />
            {linkedPaths.map(path => <Route key={path} path={path} element={<LinkedPage path={path} />} />)}
            <Route path="/halloween" element={<HalloweenArchive />} />
            <Route path="/halloween/fiesta/:slug" element={<HalloweenArchive />} />
            <Route path="/zona/asuncion" element={<Navigate replace to="/asuncion" />} />
            <Route path="/zona/san-bernardino" element={<ZonaSanBernardino />} />
            <Route path="/zona/ciudad-del-este" element={<ZonaCiudadDelEste />} />
            <Route path="/evento/:eventId" element={<EventProfile />} />
            <Route path="/club/:clubId" element={<ClubProfile />} />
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
          </Suspense>
        </HashRouter>
          </TooltipProvider>
        </AuthProvider>
      </CartProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
