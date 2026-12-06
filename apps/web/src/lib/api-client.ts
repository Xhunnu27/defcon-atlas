/**
 * DEFCON ATLAS — API Client
 * Typed fetch client with retry, timeout, and error handling.
 */

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || 'http://localhost:8000';
const REQUEST_TIMEOUT = 10_000;

export interface NeriSnapshot {
  neri: number;
  uncertainty: number;
  model_version: string;
  last_updated: string;
  breakdown: Record<string, number>;
  probability_bands: Record<string, { low: number; median: number; high: number }>;
  top_drivers: Array<{ indicator: string; name: string; contribution: number; trend: string }>;
  hotspots: Array<{ country: string; neri: number; trend: string }>;
  sources: Array<{ id: string; name: string; status: string }>;
}

export interface IndicatorValue {
  indicator_id: string;
  entity_type: string;
  entity_id: string;
  timestamp: string;
  value: number;
  normalized_value: number | null;
  uncertainty: number | null;
  as_of: string;
}

export interface SourceHealth {
  id: string;
  name: string;
  tier: string;
  category: string;
  status: string;
  freshness_hours: number | null;
  sla_hours: number;
  within_sla: boolean;
  event_count_24h: number;
}

export interface TickerItem {
  id: string;
  timestamp: string;
  headline: string;
  severity: 'low' | 'medium' | 'high';
  indicator_tags: string[];
  source: string;
  url: string;
}

export interface TimeMachineResponse {
  date: string;
  neri: number;
  uncertainty: number;
  breakdown: Record<string, number>;
  top_drivers: Array<{ indicator: string; name: string; contribution: number }>;
  hotspots: Array<{ country: string; neri: number; trend: string }>;
}

class APIError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'APIError';
  }
}

async function fetchJson<T>(path: string, options: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new APIError(response.status, body || response.statusText);
    }

    const data = await response.json();
    return data;
  } catch (err) {
    if (err instanceof APIError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(`Request timed out after ${REQUEST_TIMEOUT}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

export const api = {
  // Health
  health: () => fetchJson<{ status: string; services: Record<string, string> }>('/health'),
  readiness: () => fetchJson<{ status: string; checks: Record<string, { status: string }> }>('/health/ready'),

  // NERI
  getNeri: (params?: { as_of?: string; entity?: string }) => {
    const search = new URLSearchParams();
    if (params?.as_of) search.set('as_of', params.as_of);
    if (params?.entity) search.set('entity', params.entity);
    const query = search.toString() ? `?${search}` : '';
    return fetchJson<NeriSnapshot>(`/api/v1/neri${query}`);
  },

  // Indicators
  getIndicators: (params?: {
    indicator_id?: string;
    entity_type?: string;
    entity_id?: string;
    start?: string;
    end?: string;
  }) => {
    const search = new URLSearchParams();
    if (params?.indicator_id) search.set('indicator_id', params.indicator_id);
    if (params?.entity_type) search.set('entity_type', params.entity_type);
    if (params?.entity_id) search.set('entity_id', params.entity_id);
    if (params?.start) search.set('start', params.start);
    if (params?.end) search.set('end', params.end);
    const query = search.toString() ? `?${search}` : '';
    return fetchJson<IndicatorValue[]>(`/api/v1/indicators${query}`);
  },

  // Sources
  getSources: () => fetchJson<SourceHealth[]>('/api/v1/sources'),

  // Ticker
  getTicker: (params?: { limit?: number; severity?: string }) => {
    const search = new URLSearchParams();
    if (params?.limit) search.set('limit', String(params.limit));
    if (params?.severity) search.set('severity', params.severity);
    const query = search.toString() ? `?${search}` : '';
    return fetchJson<TickerItem[]>(`/api/v1/ticker${query}`);
  },

  // Time Machine
  getTimeMachine: (date: string) => fetchJson<TimeMachineResponse>(`/api/v1/time-machine?date=${encodeURIComponent(date)}`),

  // History
  getHistory: (params?: { start?: string; end?: string }) => {
    const search = new URLSearchParams();
    if (params?.start) search.set('start', params.start);
    if (params?.end) search.set('end', params.end);
    const query = search.toString() ? `?${search}` : '';
    return fetchJson<Array<{ date: string; neri: number; uncertainty: number; top_driver: string }>>(
      `/api/v1/history${query}`
    );
  },

  // Calibration
  getCalibration: () => fetchJson<{
    brier_score: number;
    n_forecasts: number;
    reliability_bins: Array<{ bin: number; mean_forecast: number; observed_frequency: number; n_samples: number }>;
    computed_at: string;
  }>('/api/v1/calibration'),
};

export { APIError };