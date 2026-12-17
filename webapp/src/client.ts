import { Client4 } from 'mattermost-redux/client';
import { General } from 'mattermost-redux/constants';

const PLUGIN_ID = 'cleanup-manager';
const API_BASE = '/plugins/cleanup-manager/api/v1';

export function getPluginURL(path: string): string {
  return `${API_BASE}${path}`;
}

export async function request(
  method: string,
  path: string,
  body?: unknown,
  options?: RequestInit,
): Promise<Response> {
  const url = getPluginURL(path);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const token = Client4.getToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const config: RequestInit = {
    method,
    headers,
    ...options,
  };

  if (body) {
    config.body = JSON.stringify(body);
  }

  const response = await fetch(url, config);

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const error: any = new Error(errorData.error?.message || `Request failed: ${response.status}`);
    error.status = response.status;
    error.error = errorData.error;
    throw error;
  }

  return response;
}

export async function getJSON(path: string): Promise<unknown> {
  const response = await request('GET', path);
  return response.json();
}

export async function postJSON(path: string, body: unknown): Promise<unknown> {
  const response = await request('POST', path, body);
  return response.json();
}

export async function putJSON(path: string, body: unknown): Promise<unknown> {
  const response = await request('PUT', path, body);
  return response.json();
}

export async function delJSON(path: string): Promise<unknown> {
  const response = await request('DELETE', path);
  return response.json();
}

export interface ChannelInfo {
  id: string;
  display_name: string;
  name: string;
  team_id: string;
  type: string;
  category: string;
  member_count: number;
  creator_id?: string;
  creator_deleted?: boolean;
  archived_at?: number;
  created_at: number;
}

export interface UserInfo {
  id: string;
  username: string;
  display_name: string;
  email: string;
  state: string;
  roles: string;
  last_activity_at: number;
  create_at: number;
  teams: string[];
  channel_count: number;
  channels: string[];
  is_bot: boolean;
}

export interface Field {
  id: string;
  name: string;
  description: string;
  type: string;
  options: { id: string; label: string }[];
  sort_order: number;
  created_at: number;
  updated_at: number;
  updated_by: string;
}

export interface Badge {
  id: string;
  name: string;
  color: string;
  description: string;
  enabled: boolean;
  created_at: number;
  updated_at: number;
  updated_by: string;
}

export interface Rule {
  id: string;
  name: string;
  enabled: boolean;
  conditions: { field_id: string; operator: string; value: string }[];
  badge_id: string;
  invalid_reason?: string;
  created_at: number;
  updated_at: number;
  updated_by: string;
}

export interface Settings {
  default_page_size: number;
  inactivity_threshold_days: number;
  max_badges_in_post_header: number;
  bulk_confirm_threshold: number;
}

export interface StatusResponse {
  schema_version: number;
  plugin_version: string;
  settings: Settings;
  channel_deletion_enabled: boolean;
  user_deletion_enabled: boolean;
}

export interface BadgeDisplay {
  badges: Record<string, { id: string; name: string; color: string; text_color: string }>;
  users: Record<string, string[]>;
}

export async function getStatus(): Promise<StatusResponse> {
  return getJSON('/status') as Promise<StatusResponse>;
}

export async function classifyChannels(channelIds: string[]): Promise<{ channels: ChannelInfo[] }> {
  return postJSON('/channels/classify', { channel_ids: channelIds }) as Promise<{ channels: ChannelInfo[] }>;
}

export async function getOrphanedDMs(): Promise<{ channels: ChannelInfo[] }> {
  return getJSON('/channels/orphaned-dms') as Promise<{ channels: ChannelInfo[] }>;
}

export async function prepareChannelDelete(channelIds: string[]): Promise<{ results: Array<{ channel_id: string; channel_name?: string; operation_id?: string; error?: string }> }> {
  return postJSON('/channels/delete/prepare', { channel_ids: channelIds }) as Promise<{ results: Array<{ channel_id: string; channel_name?: string; operation_id?: string; error?: string }> }>;
}

export async function unarchiveOperation(opId: string): Promise<{ status: string }> {
  return postJSON(`/operations/${opId}/unarchive`) as Promise<{ status: string }>;
}

export async function verifyOperation(opId: string, statusCode: number, errorMessage?: string): Promise<{ verified: boolean }> {
  return postJSON(`/operations/${opId}/verify`, { status_code: statusCode, error_message: errorMessage }) as Promise<{ verified: boolean }>;
}

export async function listUsers(filter?: string, page?: number, perPage?: number, showBots?: boolean): Promise<{ users: UserInfo[] }> {
  const params = new URLSearchParams();
  if (filter) params.set('filter', filter);
  if (page !== undefined) params.set('page', String(page));
  if (perPage !== undefined) params.set('per_page', String(perPage));
  if (showBots) params.set('show_bots', 'true');
  const query = params.toString();
  return getJSON(`/users${query ? `?${query}` : ''}`) as Promise<{ users: UserInfo[] }>;
}

export async function getUser(userId: string): Promise<UserInfo> {
  return getJSON(`/users/${userId}`) as Promise<UserInfo>;
}

export async function prepareUserDelete(userIds: string[]): Promise<{ results: Array<{ user_id: string; username?: string; operation_id?: string; error?: string }> }> {
  return postJSON('/users/delete/prepare', { user_ids: userIds }) as Promise<{ results: Array<{ user_id: string; username?: string; operation_id?: string; error?: string }> }>;
}

export async function listFields(): Promise<{ fields: Field[] }> {
  return getJSON('/fields') as Promise<{ fields: Field[] }>;
}

export async function createField(field: { name: string; description?: string; type: string; options?: { id: string; label: string }[]; sort_order?: number }): Promise<Field> {
  return postJSON('/fields', field) as Promise<Field>;
}

export async function updateField(id: string, field: { name: string; description?: string; type: string; options?: { id: string; label: string }[]; sort_order?: number }): Promise<Field> {
  return putJSON(`/fields/${id}`, field) as Promise<Field>;
}

export async function deleteField(id: string): Promise<{ status: string }> {
  return delJSON(`/fields/${id}`) as Promise<{ status: string }>;
}

export async function getUserAttributes(userId: string): Promise<{ attributes: Record<string, string>; badges: Array<{ badge_id: string; source: any }> }> {
  return getJSON(`/users/${userId}/attributes`) as Promise<{ attributes: Record<string, string>; badges: Array<{ badge_id: string; source: any }> }>;
}

export async function setUserAttributes(userId: string, attributes: Record<string, string>): Promise<{ status: string }> {
  return putJSON(`/users/${userId}/attributes`, { attributes }) as Promise<{ status: string }>;
}

export async function listBadges(): Promise<{ badges: Badge[] }> {
  return getJSON('/badges') as Promise<{ badges: Badge[] }>;
}

export async function createBadge(badge: { name: string; color?: string; description?: string; enabled?: boolean }): Promise<Badge> {
  return postJSON('/badges', badge) as Promise<Badge>;
}

export async function updateBadge(id: string, badge: { name: string; color?: string; description?: string; enabled?: boolean }): Promise<Badge> {
  return putJSON(`/badges/${id}`, badge) as Promise<Badge>;
}

export async function deleteBadge(id: string): Promise<{ status: string }> {
  return delJSON(`/badges/${id}`) as Promise<{ status: string }>;
}

export async function assignBadge(userId: string, badgeId: string): Promise<{ status: string }> {
  return postJSON(`/users/${userId}/badges/${badgeId}`) as Promise<{ status: string }>;
}

export async function removeBadge(userId: string, badgeId: string): Promise<{ status: string }> {
  return delJSON(`/users/${userId}/badges/${badgeId}`) as Promise<{ status: string }>;
}

export async function listRules(): Promise<{ rules: Rule[] }> {
  return getJSON('/rules') as Promise<{ rules: Rule[] }>;
}

export async function createRule(rule: { name: string; enabled?: boolean; badge_id: string; conditions: { field_id: string; operator: string; value: string }[] }): Promise<Rule> {
  return postJSON('/rules', rule) as Promise<Rule>;
}

export async function updateRule(id: string, rule: { name: string; enabled?: boolean; badge_id: string; conditions: { field_id: string; operator: string; value: string }[] }): Promise<Rule> {
  return putJSON(`/rules/${id}`, rule) as Promise<Rule>;
}

export async function deleteRule(id: string): Promise<{ status: string }> {
  return delJSON(`/rules/${id}`) as Promise<{ status: string }>;
}

export async function enableRule(id: string): Promise<{ status: string }> {
  return postJSON(`/rules/${id}/enable`) as Promise<{ status: string }>;
}

export async function disableRule(id: string): Promise<{ status: string }> {
  return postJSON(`/rules/${id}/disable`) as Promise<{ status: string }>;
}

export async function getSettings(): Promise<Settings> {
  return getJSON('/settings') as Promise<Settings>;
}

export async function setSettings(settings: Settings): Promise<Settings> {
  return putJSON('/settings', settings) as Promise<Settings>;
}

export async function getBadgeDisplay(): Promise<BadgeDisplay> {
  return getJSON('/badges/display') as Promise<BadgeDisplay>;
}
