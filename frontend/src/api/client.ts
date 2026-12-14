import {
  CableItem,
  CableUnit,
  ConnectorInfo,
  MovementItem,
  StorageLocation,
  UnitStatus,
  UserSession,
} from '../types';

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function getCookie(name: string): string | null {
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : null;
}

let activeWorkspaceId: string | null = null;

export function setActiveWorkspaceId(workspaceId: string | null) {
  activeWorkspaceId = workspaceId;
}

export function getActiveWorkspaceId(): string | null {
  return activeWorkspaceId;
}

async function ensureCsrfToken(): Promise<string | null> {
  const existing = getCookie('drawer_csrf');
  if (existing) return existing;

  try {
    const res = await fetch('/api/v1/auth/csrf', {
      method: 'GET',
      credentials: 'include',
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return data.csrfToken || getCookie('drawer_csrf');
    }
  } catch {
    // ignore network failure here; actual request will fail with clear error
  }
  return getCookie('drawer_csrf');
}

interface RequestOptions extends RequestInit {
  workspaceId?: string | null;
  skipWorkspaceHeader?: boolean;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const wsId = options.workspaceId ?? activeWorkspaceId;
  if (!options.skipWorkspaceHeader && wsId) {
    headers.set('x-workspace-id', wsId);
  }

  if (isMutating) {
    const csrfToken = await ensureCsrfToken();
    if (csrfToken) {
      headers.set('x-csrf-token', csrfToken);
    }
  }

  const res = await fetch(path, {
    ...options,
    method,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }

  if (!res.ok) {
    const errMsg =
      data?.error?.message ||
      data?.message ||
      `Anfrage fehlgeschlagen (HTTP ${res.status})`;
    throw new ApiError(errMsg, res.status, data?.error?.code, data?.error?.details);
  }

  return data as T;
}

// --- Mappers ---

function normalizeStatus(status?: string): UnitStatus {
  const s = (status || 'STORED').toLowerCase();
  if (s === 'in_use' || s === 'loaned' || s === 'missing' || s === 'retired') {
    return s;
  }
  return 'stored';
}

export function mapBackendUnit(raw: any): CableUnit {
  return {
    id: raw.id,
    itemId: raw.itemId,
    unitIdentifier: raw.unitIdentifier ?? null,
    serialNumber: raw.serialNumber ?? null,
    status: normalizeStatus(raw.status),
    storageLocationId: raw.storageLocationId ?? null,
    location_name: raw.storageLocation?.name ?? raw.location_name ?? null,
    usageLocation: raw.usageLocation ?? null,
    usage_place: raw.usageLocation ?? null,
    notes: raw.notes ?? null,
    version: raw.version,
    updatedAt: raw.updatedAt,
  };
}

export function mapBackendCable(raw: any): CableItem {
  const units: CableUnit[] = Array.isArray(raw.units)
    ? raw.units.map(mapBackendUnit)
    : [];

  const firstStoredLoc =
    units.find((u) => u.location_name)?.location_name ||
    raw.storageLocationName ||
    '';

  return {
    id: raw.id,
    name: raw.name,
    category: raw.category || 'CABLE',
    connector_a: raw.connector_a || raw.connectorA || '',
    connector_b: raw.connector_b || raw.connectorB || '',
    color: raw.color || '',
    length_cm: raw.length_cm ?? raw.lengthCm ?? null,
    cable_standard: raw.cable_standard ?? raw.cableStandard ?? null,
    manufacturer: raw.manufacturer ?? null,
    model: raw.model ?? null,
    notes: raw.notes ?? raw.description ?? '',
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    reference_code: raw.internalReference ?? raw.sku ?? undefined,
    total: typeof raw.total === 'number' ? raw.total : units.length,
    stored:
      typeof raw.stored === 'number'
        ? raw.stored
        : units.filter((u) => u.status === 'stored').length,
    in_use:
      typeof raw.in_use === 'number'
        ? raw.in_use
        : units.filter((u) => u.status === 'in_use').length,
    loaned:
      typeof raw.loaned === 'number'
        ? raw.loaned
        : units.filter((u) => u.status === 'loaned').length,
    missing:
      typeof raw.missing === 'number'
        ? raw.missing
        : units.filter((u) => u.status === 'missing').length,
    retired: units.filter((u) => u.status === 'retired').length,
    units,
    storageLocationName: firstStoredLoc,
    createdAt: raw.createdAt,
  };
}

export function mapBackendLocation(raw: any): StorageLocation {
  return {
    id: raw.id,
    name: raw.name,
    type: raw.type,
    parentId: raw.parentId ?? null,
    description: raw.description ?? null,
    sortOrder: raw.sortOrder ?? 0,
    unitCount: raw._count?.units ?? raw.unitCount ?? 0,
    childCount: raw._count?.children ?? raw.childCount ?? 0,
    children: Array.isArray(raw.children)
      ? raw.children.map(mapBackendLocation)
      : undefined,
  };
}

function formatMovementActionTitle(raw: any): string {
  const itemName = raw.item?.name || 'Eintrag';
  switch (raw.action) {
    case 'ITEM_CREATED':
      return `${itemName} neu angelegt`;
    case 'ITEM_UPDATED':
      return `${itemName} aktualisiert`;
    case 'ITEM_ARCHIVED':
      return `${itemName} archiviert`;
    case 'UNIT_ADDED':
      return `Einheit zu ${itemName} hinzugefügt`;
    case 'UNIT_MOVED':
      return `${itemName} umgelagert`;
    case 'UNIT_ASSIGNED':
      return `${itemName} in Verwendung genommen`;
    case 'UNIT_RETURNED':
      return `${itemName} ins Lager zurückgebucht`;
    case 'UNIT_LOANED':
      return `${itemName} verliehen`;
    case 'UNIT_MARKED_MISSING':
      return `${itemName} als vermisst markiert`;
    case 'UNIT_RETIRED':
      return `${itemName} ausgemustert`;
    case 'LOCATION_CREATED':
      return raw.reason || 'Lagerort erstellt';
    case 'LOCATION_MOVED':
      return raw.reason || 'Lagerort verschoben';
    case 'LOCATION_DELETED':
      return raw.reason || 'Lagerort gelöscht';
    default:
      return raw.reason || raw.action;
  }
}

function mapMovementActionType(action: string): string {
  switch (action) {
    case 'UNIT_RETURNED':
      return 'return';
    case 'UNIT_ASSIGNED':
      return 'assign';
    case 'UNIT_MOVED':
    case 'LOCATION_MOVED':
      return 'move';
    case 'UNIT_ADDED':
    case 'ITEM_CREATED':
    case 'LOCATION_CREATED':
      return 'add';
    case 'UNIT_MARKED_MISSING':
      return 'missing';
    default:
      return 'update';
  }
}

export function mapBackendMovement(raw: any): MovementItem {
  const date = raw.timestamp ? new Date(raw.timestamp) : new Date();
  const actorName = raw.actor?.displayName || raw.actor?.username || 'SY';
  const initials = actorName
    .split(/\s+/)
    .map((p: string) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const dateGroup = date.toLocaleDateString('de-DE', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const timeLabel = date.toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return {
    id: raw.id,
    action: mapMovementActionType(raw.action),
    title: formatMovementActionTitle(raw),
    item_name: raw.item?.name,
    unit_name: raw.unit?.unitIdentifier ?? undefined,
    from: raw.previousState?.usageLocation || raw.previousState?.storageLocationName || undefined,
    to: raw.newState?.usageLocation || raw.newState?.storageLocationName || undefined,
    user_initials: initials || 'SY',
    timestamp: `${timeLabel} Uhr`,
    date_group: dateGroup,
  };
}

// --- API Methods ---

export interface MeResponse {
  id: string;
  username: string;
  email: string;
  displayName: string;
  avatarUrl?: string | null;
  preferredLanguage: string;
  preferredTheme: string;
  timezone: string;
  workspaces: Array<{
    workspaceId: string;
    name: string;
    slug: string;
    icon?: string | null;
    role: string;
  }>;
}

export async function fetchMe(): Promise<MeResponse> {
  return apiRequest<MeResponse>('/api/v1/me', { skipWorkspaceHeader: true });
}

export async function logoutSession(): Promise<void> {
  await apiRequest('/api/v1/auth/logout', {
    method: 'POST',
    skipWorkspaceHeader: true,
  });
}

export async function fetchInventory(limit = 100): Promise<CableItem[]> {
  const data = await apiRequest<{ items: any[] }>(`/api/v1/search?limit=${limit}`);
  return (data.items || []).map(mapBackendCable);
}

export async function fetchStorageLocations(): Promise<StorageLocation[]> {
  const data = await apiRequest<any[]>('/api/v1/storage/locations');
  return Array.isArray(data) ? data.map(mapBackendLocation) : [];
}

export async function createStorageLocation(input: {
  name: string;
  type: StorageLocation['type'];
  parentId?: string | null;
  description?: string | null;
  referenceCode?: string | null;
}): Promise<StorageLocation> {
  const created = await apiRequest<any>('/api/v1/storage/locations', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return mapBackendLocation(created);
}

export async function deleteStorageLocation(id: string): Promise<void> {
  await apiRequest(`/api/v1/storage/locations/${id}`, {
    method: 'DELETE',
  });
}

export async function fetchMovements(limit = 50): Promise<MovementItem[]> {
  const data = await apiRequest<{ items: any[] }>(`/api/v1/movements?limit=${limit}`);
  return (data.items || []).map(mapBackendMovement);
}

export async function fetchConnectors(): Promise<ConnectorInfo[]> {
  const data = await apiRequest<any[]>('/api/v1/connectors');
  return Array.isArray(data)
    ? data.map((c) => ({
        name: c.name,
        family: c.family,
        description: c.description || undefined,
        isCustom: Boolean(c.isCustom),
      }))
    : [];
}

export async function createCustomConnector(input: {
  name: string;
  family?: string;
  description?: string;
}): Promise<ConnectorInfo> {
  const created = await apiRequest<any>('/api/v1/connectors', {
    method: 'POST',
    body: JSON.stringify({
      name: input.name,
      family: input.family || 'OTHER',
      description: input.description,
    }),
  });
  return {
    name: created.name,
    family: created.family,
    description: created.description || undefined,
    isCustom: true,
  };
}

export async function createCable(input: {
  name: string;
  connectorA: string;
  connectorB: string;
  color?: string;
  lengthCm?: number | null;
  cableStandard?: string | null;
  manufacturer?: string | null;
  notes?: string | null;
  quantity: number;
  locationId?: string | null;
}): Promise<any> {
  return apiRequest('/api/v1/cables', {
    method: 'POST',
    body: JSON.stringify({
      name: input.name,
      connectorA: input.connectorA,
      connectorB: input.connectorB,
      color: input.color || null,
      lengthCm: input.lengthCm || null,
      cableStandard: input.cableStandard || null,
      manufacturer: input.manufacturer || null,
      notes: input.notes || null,
      quantity: input.quantity,
      locationId: input.locationId || null,
      status: 'STORED',
    }),
  });
}

export async function addUnitToItem(
  itemId: string,
  input: { storageLocationId?: string | null; notes?: string | null }
): Promise<CableUnit> {
  const unit = await apiRequest<any>(`/api/v1/inventory/items/${itemId}/units`, {
    method: 'POST',
    body: JSON.stringify({
      status: 'STORED',
      storageLocationId: input.storageLocationId || null,
      notes: input.notes || null,
    }),
  });
  return mapBackendUnit(unit);
}

export async function assignUnit(input: {
  unitId: string;
  usageLocation: string;
  notes?: string | null;
}): Promise<any> {
  return apiRequest('/api/v1/assignments/assign', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function returnUnit(input: {
  unitId: string;
  storageLocationId: string;
  notes?: string | null;
}): Promise<any> {
  return apiRequest('/api/v1/assignments/return', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateUnitStatus(
  unitId: string,
  input: {
    status: UnitStatus;
    storageLocationId?: string | null;
    usageLocation?: string | null;
    notes?: string | null;
  }
): Promise<CableUnit> {
  const updated = await apiRequest<any>(`/api/v1/units/${unitId}`, {
    method: 'PATCH',
    body: JSON.stringify({
      status: input.status.toUpperCase(),
      storageLocationId: input.storageLocationId,
      usageLocation: input.usageLocation,
      notes: input.notes,
    }),
  });
  return mapBackendUnit(updated);
}

export async function updateUserProfile(input: { displayName: string }): Promise<any> {
  return apiRequest('/api/v1/me', {
    method: 'PATCH',
    body: JSON.stringify(input),
    skipWorkspaceHeader: true,
  });
}

export async function updateUserPreferences(input: {
  preferredTheme?: 'dark' | 'light';
  preferredLanguage?: string;
}): Promise<any> {
  return apiRequest('/api/v1/me/preferences', {
    method: 'PATCH',
    body: JSON.stringify(input),
    skipWorkspaceHeader: true,
  });
}

export async function updateWorkspaceDetails(
  workspaceId: string,
  input: { name: string }
): Promise<any> {
  return apiRequest(`/api/v1/workspaces/${workspaceId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
    workspaceId,
  });
}

export function buildUserSessionFromMe(me: MeResponse): {
  session: UserSession;
  workspaceId: string | null;
  workspaceSlug: string | null;
} {
  const primary = me.workspaces?.[0];
  return {
    session: {
      id: me.id,
      email: me.email,
      username: me.username,
      displayName: me.displayName,
      role: primary?.role || 'OWNER',
      workspaceName: primary?.name || 'Mein Workspace',
    },
    workspaceId: primary?.workspaceId || null,
    workspaceSlug: primary?.slug || null,
  };
}
