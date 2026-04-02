import type { Page, Route } from '@playwright/test';

const WASENDER_API = 'https://www.wasenderapi.com/api/send-message';

export interface RecordedMessage {
  template: string;
  to: string;
  variables: Record<string, string>;
}

export function setupWasenderMock(page: Page): RecordedMessage[] {
  const messages: RecordedMessage[] = [];

  void page.route(WASENDER_API, async (route: Route) => {
    const body = route.request().postDataJSON() as { text?: string; to?: string } | null;
    messages.push({
      template: 'intercepted',
      to: body?.to ?? '',
      variables: {},
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, message_id: `mock-${Date.now()}` }),
    });
  });

  return messages;
}

// Intercept the internal wasender-send Edge Function call
export async function setupWasenderEdgeMock(page: Page, supabaseUrl: string): Promise<RecordedMessage[]> {
  const messages: RecordedMessage[] = [];

  await page.route(`${supabaseUrl}/functions/v1/wasender-send`, async (route: Route) => {
    const body = route.request().postDataJSON() as { template?: string; to?: string; variables?: Record<string,string> } | null;
    if (body) {
      messages.push({
        template: body.template ?? '',
        to: body.to ?? '',
        variables: body.variables ?? {},
      });
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, message_id: `mock-${Date.now()}` }),
    });
  });

  return messages;
}
