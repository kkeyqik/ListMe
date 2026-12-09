/**
 * The analytics event catalog, shared by the browser (track()) and the
 * /api/track route, which drops any name not listed here.
 * Pure module: safe to import from client and server code.
 */
export const ANALYTICS_EVENTS = [
  // Navigation and acquisition
  'page_view',
  'web_vital',
  'outbound_click',
  // Search and discovery
  'search',
  'search_filter',
  'search_no_results',
  'search_result_click',
  'listing_card_click',
  // Listing page engagement
  'listing_gallery_open',
  'listing_video_play',
  'listing_share',
  'listing_map_open',
  'listing_similar_click',
  // Conversion: enquiry funnel
  'enquiry_click',
  'enquiry_login_prompt',
  'enquiry_phone_verify_prompt',
  'enquiry_submit',
  'enquiry_error',
  'contact_reveal',
  'contact_call_click',
  'contact_whatsapp_click',
  // Saves
  'shortlist_add',
  'shortlist_remove',
  // Accounts
  'login_view',
  'login_otp_sent',
  'login_success',
  'login_error',
  'signup_complete',
  'logout',
  // Supply: post-property funnel
  'post_start',
  'post_step_view',
  'post_step_error',
  'post_submit',
  'post_submit_error',
  // Other
  'newsletter_signup',
  'consent_update',
] as const;

export type AnalyticsEventName = (typeof ANALYTICS_EVENTS)[number];

const EVENT_SET: ReadonlySet<string> = new Set(ANALYTICS_EVENTS);

export function isAnalyticsEvent(name: unknown): name is AnalyticsEventName {
  return typeof name === 'string' && EVENT_SET.has(name);
}

/** Event props: flat, small, primitive values only. */
export type AnalyticsProps = Record<string, string | number | boolean | null | undefined>;

/** Steps of the post-property form, in order (dashboard/listings/new). */
export const POST_STEPS = ['type_title', 'location', 'specs_price', 'amenities', 'media'] as const;
