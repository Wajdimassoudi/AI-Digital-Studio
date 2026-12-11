import { AirforceAdapter } from './airforceAdapter.ts';
import type { ProviderAdapter } from './types.ts';

const adapters = new Map<string, ProviderAdapter>();

// Register primary Api.Airforce provider (additional providers can be registered here later)
const airforce = new AirforceAdapter();
adapters.set(airforce.id, airforce);

export function registerProviderAdapter(adapter: ProviderAdapter) {
  adapters.set(adapter.id, adapter);
}

export function getProviderAdapter(providerId: string): ProviderAdapter {
  const adapter = adapters.get(providerId);
  if (!adapter) {
    throw new Error(`Provider adapter "${providerId}" is not registered.`);
  }
  return adapter;
}

export function listProviderAdapters(): Array<{ id: string; name: string }> {
  return Array.from(adapters.values()).map((a) => ({ id: a.id, name: a.name }));
}
