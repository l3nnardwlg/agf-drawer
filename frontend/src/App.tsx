import React, { useState, useEffect, useCallback } from 'react';
import {
  AppRoute,
  ActiveView,
  CableItem,
  CableUnit,
  StorageLocation,
  MovementItem,
  ConnectorInfo,
  UserSession,
} from './types';
import {
  ApiError,
  addUnitToItem,
  assignUnit,
  buildUserSessionFromMe,
  createCable,
  createCustomConnector,
  createStorageLocation,
  deleteStorageLocation,
  fetchConnectors,
  fetchInventory,
  fetchMe,
  fetchMovements,
  fetchStorageLocations,
  logoutSession,
  returnUnit as returnUnitApi,
  setActiveWorkspaceId,
  updateUnitStatus,
  updateUserPreferences,
  updateUserProfile,
  updateWorkspaceDetails,
} from './api/client';

// Public SaaS Views
import { LandingPageView } from './views/LandingPageView';
import { FeaturesPageView } from './views/FeaturesPageView';
import { PricingPageView } from './views/PricingPageView';
import { AuthPageView } from './views/AuthPageView';
import { ImpressumView } from './views/ImpressumView';
import { DatenschutzView } from './views/DatenschutzView';
import { AgbView } from './views/AgbView';

// Dashboard Components
import { Sidebar } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import { MobileNavbar } from './components/MobileNavbar';
import { CommandPalette } from './components/CommandPalette';
import { AddCableModal } from './components/AddCableModal';
import { ReturnCableModal } from './components/ReturnCableModal';
import { ConnectorCatalogModal } from './components/ConnectorCatalogModal';

// Dashboard Views
import { OverviewView } from './views/OverviewView';
import { CableFinderView } from './views/CableFinderView';
import { CableDetailView } from './views/CableDetailView';
import { StorageView } from './views/StorageView';
import { InUseView } from './views/InUseView';
import { InventoryView } from './views/InventoryView';
import { MovementsView } from './views/MovementsView';
import { SettingsView } from './views/SettingsView';
import { DesignSystemView } from './views/DesignSystemView';

export const App: React.FC = () => {
  const parseCurrentRoute = (): AppRoute => {
    const path = window.location.pathname;
    if (path.startsWith('/dashboard')) return 'dashboard';
    if (path === '/login') return 'login';
    if (path === '/register') return 'register';
    if (path === '/features') return 'features';
    if (path === '/pricing') return 'pricing';
    if (path === '/impressum') return 'impressum';
    if (path === '/datenschutz') return 'datenschutz';
    if (path === '/agb') return 'agb';
    return 'landing';
  };

  const [currentRoute, setCurrentRoute] = useState<AppRoute>(parseCurrentRoute);
  const [currentUser, setCurrentUser] = useState<UserSession | null>(null);
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [workspaceSlug, setWorkspaceSlug] = useState<string | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState<boolean>(true);
  const [isLoadingData, setIsLoadingData] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Dashboard Sub-View State
  const [activeView, setActiveView] = useState<ActiveView>('overview');
  const [selectedCable, setSelectedCable] = useState<CableItem | null>(null);
  const [isLightMode, setIsLightMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('agf_drawer_theme') === 'light';
    } catch {
      return false;
    }
  });
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Real Backend Data States (no mock data)
  const [cables, setCables] = useState<CableItem[]>([]);
  const [storageLocations, setStorageLocations] = useState<StorageLocation[]>([]);
  const [movements, setMovements] = useState<MovementItem[]>([]);
  const [connectors, setConnectors] = useState<ConnectorInfo[]>([]);

  // Modals
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isAddCableModalOpen, setIsAddCableModalOpen] = useState(false);
  const [isReturnModalOpen, setIsReturnModalOpen] = useState(false);
  const [returnUnit, setReturnUnit] = useState<CableUnit | null>(null);
  const [returnCableName, setReturnCableName] = useState<string>('');
  const [isCatalogOpen, setIsCatalogOpen] = useState(false);
  const [catalogSide, setCatalogSide] = useState<'A' | 'B'>('A');

  const navigateRoute = (route: AppRoute) => {
    setCurrentRoute(route);
    let path = '/';
    if (route === 'dashboard') path = '/dashboard';
    else if (route === 'login') path = '/login';
    else if (route === 'register') path = '/register';
    else if (route === 'features') path = '/features';
    else if (route === 'pricing') path = '/pricing';
    else if (route === 'impressum') path = '/impressum';
    else if (route === 'datenschutz') path = '/datenschutz';
    else if (route === 'agb') path = '/agb';

    window.history.pushState({ route }, '', path);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const handlePopState = () => {
      setCurrentRoute(parseCurrentRoute());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Synchronize theme with DOM element class and localStorage
  useEffect(() => {
    if (isLightMode) {
      document.documentElement.classList.add('light');
      document.documentElement.classList.remove('dark');
      try {
        localStorage.setItem('agf_drawer_theme', 'light');
      } catch {
        // ignore storage errors
      }
    } else {
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
      try {
        localStorage.setItem('agf_drawer_theme', 'dark');
      } catch {
        // ignore storage errors
      }
    }
  }, [isLightMode]);

  const refreshWorkspaceData = useCallback(
    async (wsId: string, selectedCableId?: string | null) => {
      setActiveWorkspaceId(wsId);
      setIsLoadingData(true);
      setErrorBanner(null);
      try {
        const [invItems, locs, movs, conns] = await Promise.all([
          fetchInventory(100),
          fetchStorageLocations(),
          fetchMovements(50),
          fetchConnectors(),
        ]);
        setCables(invItems);
        setStorageLocations(locs);
        setMovements(movs);
        setConnectors(conns);

        if (selectedCableId) {
          const refreshed = invItems.find((c) => c.id === selectedCableId) || null;
          setSelectedCable(refreshed);
        }
      } catch (err: any) {
        if (err instanceof ApiError && err.status === 401) {
          setCurrentUser(null);
          setWorkspaceId(null);
          setActiveWorkspaceId(null);
          localStorage.removeItem('agf_drawer_user');
          return;
        }
        setErrorBanner(err?.message || 'Daten konnten nicht vom Backend geladen werden.');
      } finally {
        setIsLoadingData(false);
      }
    },
    []
  );

  const bootstrapSession = useCallback(async () => {
    setIsCheckingSession(true);
    try {
      const me = await fetchMe();
      const { session, workspaceId: wsId, workspaceSlug: wsSlug } = buildUserSessionFromMe(me);
      setCurrentUser(session);
      setWorkspaceId(wsId);
      setWorkspaceSlug(wsSlug);
      localStorage.setItem('agf_drawer_user', JSON.stringify(session));

      if (me.preferredTheme === 'light' || me.preferredTheme === 'dark') {
        setIsLightMode(me.preferredTheme === 'light');
      }

      if (wsId) {
        await refreshWorkspaceData(wsId);
      }
    } catch {
      setCurrentUser(null);
      setWorkspaceId(null);
      setWorkspaceSlug(null);
      setActiveWorkspaceId(null);
      localStorage.removeItem('agf_drawer_user');
    } finally {
      setIsCheckingSession(false);
    }
  }, [refreshWorkspaceData]);

  useEffect(() => {
    bootstrapSession();
  }, [bootstrapSession]);

  // Global Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleToggleLightMode = (mode?: 'dark' | 'light') => {
    const nextIsLight = mode ? mode === 'light' : !isLightMode;
    setIsLightMode(nextIsLight);
    if (currentUser) {
      updateUserPreferences({ preferredTheme: nextIsLight ? 'light' : 'dark' }).catch(() => {});
    }
  };

  const handleLogout = async () => {
    try {
      await logoutSession();
    } catch {
      // ignore network errors on logout
    }
    localStorage.removeItem('agf_drawer_user');
    setCurrentUser(null);
    setWorkspaceId(null);
    setWorkspaceSlug(null);
    setActiveWorkspaceId(null);
    setCables([]);
    setStorageLocations([]);
    setMovements([]);
    setConnectors([]);
    setSelectedCable(null);
    navigateRoute('login');
  };

  const handleSelectCable = (cable: CableItem) => {
    setSelectedCable(cable);
    setActiveView('cable-detail');
  };

  const handleOpenReturnModal = (unit: CableUnit, cableTitle?: string) => {
    setReturnUnit(unit);
    setReturnCableName(cableTitle || selectedCable?.name || 'Kabel');
    setIsReturnModalOpen(true);
  };

  const handleConfirmReturn = async (
    unitId: string,
    targetLocationId: string,
    returnNotes?: string
  ) => {
    if (!workspaceId) return;
    setErrorBanner(null);
    try {
      await returnUnitApi({
        unitId,
        storageLocationId: targetLocationId,
        notes: returnNotes || null,
      });
      await refreshWorkspaceData(workspaceId, selectedCable?.id);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Rückgabe konnte nicht gespeichert werden.');
    }
  };

  const handleUpdateUnitStatus = async (
    unitId: string,
    newStatus: CableUnit['status'],
    usageLocation?: string
  ) => {
    if (!workspaceId) return;
    setErrorBanner(null);
    try {
      if (newStatus === 'in_use') {
        await assignUnit({
          unitId,
          usageLocation: usageLocation || 'Arbeitsplatz',
        });
      } else {
        await updateUnitStatus(unitId, {
          status: newStatus,
          usageLocation: null,
        });
      }
      await refreshWorkspaceData(workspaceId, selectedCable?.id);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Status konnte nicht aktualisiert werden.');
    }
  };

  const handleAddCable = async (
    newCableData: Partial<CableItem>,
    initialCount: number,
    locationId?: string
  ) => {
    if (!workspaceId) return;
    setErrorBanner(null);
    try {
      await createCable({
        name: newCableData.name || `${newCableData.connector_a} auf ${newCableData.connector_b}`,
        connectorA: newCableData.connector_a || 'USB-C',
        connectorB: newCableData.connector_b || 'USB-A',
        color: newCableData.color || undefined,
        lengthCm: newCableData.length_cm ?? null,
        cableStandard: newCableData.cable_standard ?? null,
        manufacturer: newCableData.manufacturer ?? null,
        notes: newCableData.notes ?? null,
        quantity: initialCount,
        locationId: locationId || null,
      });
      await refreshWorkspaceData(workspaceId, selectedCable?.id);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Kabel konnte nicht angelegt werden.');
    }
  };

  const handleAddUnitToCable = async (cableId: string) => {
    if (!workspaceId) return;
    setErrorBanner(null);
    try {
      const cable = cables.find((c) => c.id === cableId);
      const defaultLocId =
        cable?.units?.find((u) => u.storageLocationId)?.storageLocationId ||
        storageLocations[0]?.id ||
        null;
      await addUnitToItem(cableId, { storageLocationId: defaultLocId });
      await refreshWorkspaceData(workspaceId, selectedCable?.id);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Einheit konnte nicht hinzugefügt werden.');
    }
  };

  const handleAddLocation = async (
    name: string,
    type: StorageLocation['type'],
    parentId?: string
  ) => {
    if (!workspaceId) return;
    setErrorBanner(null);
    try {
      await createStorageLocation({
        name,
        type,
        parentId: parentId || null,
      });
      await refreshWorkspaceData(workspaceId, selectedCable?.id);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Lagerort konnte nicht angelegt werden.');
      throw err;
    }
  };

  const handleDeleteLocation = async (id: string) => {
    if (!workspaceId) return;
    setErrorBanner(null);
    try {
      await deleteStorageLocation(id);
      await refreshWorkspaceData(workspaceId, selectedCable?.id);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Lagerort konnte nicht gelöscht werden.');
    }
  };

  const handleCreateCustomConnector = async (name: string) => {
    if (!workspaceId) return;
    setErrorBanner(null);
    try {
      const created = await createCustomConnector({ name });
      setConnectors((prev) => [...prev, created]);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Anschluss konnte nicht erstellt werden.');
      throw err;
    }
  };

  const handleSaveProfile = async (displayName: string) => {
    await updateUserProfile({ displayName });
    setCurrentUser((prev) => (prev ? { ...prev, displayName } : prev));
  };

  const handleSaveWorkspace = async (name: string) => {
    if (!workspaceId) return;
    await updateWorkspaceDetails(workspaceId, { name });
    setCurrentUser((prev) => (prev ? { ...prev, workspaceName: name } : prev));
  };

  const getBreadcrumbs = () => {
    switch (activeView) {
      case 'overview':
        return ['Übersicht'];
      case 'cable-finder':
        return ['Kabel-Finder', 'Katalog'];
      case 'cable-detail':
        return ['Kabel-Finder', selectedCable?.name || 'Detail'];
      case 'storage':
        return ['Lagerorte', 'Schrankverwaltung'];
      case 'in-use':
        return ['In Verwendung', 'Aktive Kabel'];
      case 'inventory':
        return ['Inventar', 'Gesamtbestand'];
      case 'movements':
        return ['Bewegungsverlauf', 'Audit-Log'];
      case 'settings':
        return ['Einstellungen'];
      case 'design-system':
        return ['UI-Bibliothek', 'Design System 002'];
      default:
        return ['Kabel-Finder'];
    }
  };

  // Public pages
  if (currentRoute === 'landing') {
    return (
      <LandingPageView
        onNavigateRoute={navigateRoute}
        onOpenDashboard={() => navigateRoute('dashboard')}
      />
    );
  }

  if (currentRoute === 'features') {
    return (
      <FeaturesPageView
        onNavigateRoute={navigateRoute}
        onOpenDashboard={() => navigateRoute('dashboard')}
      />
    );
  }

  if (currentRoute === 'pricing') {
    return (
      <PricingPageView
        onNavigateRoute={navigateRoute}
        onOpenDashboard={() => navigateRoute('dashboard')}
      />
    );
  }

  if (currentRoute === 'impressum') {
    return (
      <ImpressumView
        onNavigateRoute={navigateRoute}
        onOpenDashboard={() => navigateRoute('dashboard')}
      />
    );
  }

  if (currentRoute === 'datenschutz') {
    return (
      <DatenschutzView
        onNavigateRoute={navigateRoute}
        onOpenDashboard={() => navigateRoute('dashboard')}
      />
    );
  }

  if (currentRoute === 'agb') {
    return (
      <AgbView
        onNavigateRoute={navigateRoute}
        onOpenDashboard={() => navigateRoute('dashboard')}
      />
    );
  }

  if (currentRoute === 'login' || currentRoute === 'register') {
    return (
      <AuthPageView
        initialMode={currentRoute === 'register' ? 'register' : 'login'}
        onNavigateRoute={navigateRoute}
        onAuthSuccess={() => {
          bootstrapSession();
          navigateRoute('dashboard');
        }}
      />
    );
  }

  if (currentRoute === 'dashboard' && isCheckingSession) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 border-2 border-[#0057FF] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-neutral-400">Sitzung wird überprüft...</p>
        </div>
      </div>
    );
  }

  if (currentRoute === 'dashboard' && !currentUser) {
    return (
      <AuthPageView
        initialMode="login"
        onNavigateRoute={navigateRoute}
        onAuthSuccess={() => {
          bootstrapSession();
          navigateRoute('dashboard');
        }}
      />
    );
  }

  const inUseCount = cables.reduce((acc, c) => acc + (c.in_use || 0), 0);

  return (
    <div className={`min-h-screen flex ${isLightMode ? 'bg-[#F9F9FB] text-neutral-900' : 'bg-black text-white'}`}>
      {/* Desktop Sidebar */}
      <div className="hidden md:block">
        <Sidebar
          activeView={activeView}
          onNavigate={(view) => {
            setActiveView(view);
            if (view !== 'cable-detail') setSelectedCable(null);
          }}
          stats={{
            cablesCount: cables.reduce((acc, c) => acc + c.total, 0),
            inUseCount,
            storageCount: storageLocations.length,
          }}
          currentWorkspace={currentUser?.workspaceName || 'Mein Workspace'}
          currentUser={currentUser}
          isLightMode={isLightMode}
          onLogout={handleLogout}
        />
      </div>

      {/* Main Container */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <TopHeader
          activeView={activeView}
          breadcrumbs={getBreadcrumbs()}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          onOpenAddModal={() => setIsAddCableModalOpen(true)}
          isLightMode={isLightMode}
          onToggleLightMode={() => handleToggleLightMode()}
          onOpenCatalogModal={() => {
            setCatalogSide('A');
            setIsCatalogOpen(true);
          }}
          onNavigateLanding={() => navigateRoute('landing')}
        />

        {/* Error & Loading Banner */}
        {errorBanner && (
          <div className="mx-4 md:mx-8 mt-3 px-4 py-2.5 rounded-xl bg-red-950/70 border border-red-800/80 text-red-200 text-xs flex items-center justify-between gap-3">
            <span>{errorBanner}</span>
            <button
              onClick={() => setErrorBanner(null)}
              className="text-red-300 hover:text-white font-semibold shrink-0"
            >
              Schließen
            </button>
          </div>
        )}

        {isLoadingData && (
          <div className="h-0.5 w-full bg-neutral-900 overflow-hidden">
            <div className="h-full w-1/3 bg-[#0057FF] animate-pulse" />
          </div>
        )}

        {/* View Viewport */}
        <main className="flex-1 overflow-y-auto pb-16 md:pb-6">
          {activeView === 'overview' && (
            <OverviewView
              cables={cables}
              storageLocations={storageLocations}
              movements={movements}
              onSelectCable={handleSelectCable}
              onNavigate={(view) => setActiveView(view)}
              onOpenAddModal={() => setIsAddCableModalOpen(true)}
              onSearchSubmit={(q) => {
                setSearchQuery(q);
                setActiveView('cable-finder');
              }}
              isLightMode={isLightMode}
            />
          )}

          {activeView === 'cable-finder' && (
            <CableFinderView
              cables={cables}
              onSelectCable={handleSelectCable}
              onOpenAddModal={() => setIsAddCableModalOpen(true)}
              initialSearchQuery={searchQuery}
              isLightMode={isLightMode}
            />
          )}

          {activeView === 'cable-detail' && selectedCable && (
            <CableDetailView
              cable={selectedCable}
              storageLocations={storageLocations}
              movements={movements}
              onBack={() => setActiveView('cable-finder')}
              onOpenReturnModal={(unit) => handleOpenReturnModal(unit, selectedCable.name)}
              onUpdateUnitStatus={handleUpdateUnitStatus}
              onAddUnit={handleAddUnitToCable}
              isLightMode={isLightMode}
            />
          )}

          {activeView === 'storage' && (
            <StorageView
              storageLocations={storageLocations}
              cables={cables}
              onSelectCable={handleSelectCable}
              onAddLocation={handleAddLocation}
              onDeleteLocation={handleDeleteLocation}
              isLightMode={isLightMode}
            />
          )}

          {activeView === 'in-use' && (
            <InUseView
              cables={cables}
              onOpenReturnModal={handleOpenReturnModal}
              onSelectCable={handleSelectCable}
              isLightMode={isLightMode}
            />
          )}

          {activeView === 'inventory' && (
            <InventoryView
              cables={cables}
              onSelectCable={handleSelectCable}
              onOpenAddModal={() => setIsAddCableModalOpen(true)}
              isLightMode={isLightMode}
            />
          )}

          {activeView === 'movements' && (
            <MovementsView movements={movements} isLightMode={isLightMode} />
          )}

          {activeView === 'settings' && (
            <SettingsView
              currentUser={currentUser}
              workspaceSlug={workspaceSlug}
              isLightMode={isLightMode}
              onToggleLightMode={handleToggleLightMode}
              onLogout={handleLogout}
              onSaveProfile={handleSaveProfile}
              onSaveWorkspace={handleSaveWorkspace}
            />
          )}

          {activeView === 'design-system' && <DesignSystemView />}
        </main>

        <MobileNavbar
          activeView={activeView}
          onNavigate={(view) => {
            setActiveView(view);
            if (view !== 'cable-detail') setSelectedCable(null);
          }}
          onOpenAddModal={() => setIsAddCableModalOpen(true)}
          isLightMode={isLightMode}
        />
      </div>

      {/* Global Command Palette Modal (⌘K) */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        cables={cables}
        storageLocations={storageLocations}
        onSelectCable={handleSelectCable}
        onSelectStorage={() => {
          setActiveView('storage');
        }}
        onNavigate={(view) => setActiveView(view)}
        onOpenAddModal={() => setIsAddCableModalOpen(true)}
      />

      {/* Add Cable Modal */}
      <AddCableModal
        isOpen={isAddCableModalOpen}
        onClose={() => setIsAddCableModalOpen(false)}
        onAddCable={handleAddCable}
        storageLocations={storageLocations}
        onOpenConnectorCatalog={(side) => {
          setCatalogSide(side);
          setIsCatalogOpen(true);
        }}
      />

      {/* Return Cable / Einlagern Modal */}
      <ReturnCableModal
        isOpen={isReturnModalOpen}
        onClose={() => setIsReturnModalOpen(false)}
        unit={returnUnit}
        cableName={returnCableName}
        storageLocations={storageLocations}
        onConfirmReturn={handleConfirmReturn}
      />

      {/* Connector Catalog Modal */}
      <ConnectorCatalogModal
        isOpen={isCatalogOpen}
        onClose={() => setIsCatalogOpen(false)}
        connectors={connectors}
        onCreateCustomConnector={handleCreateCustomConnector}
        onSelectConnector={() => {
          // selected connector handled by catalog trigger
        }}
      />
    </div>
  );
};
export default App;
