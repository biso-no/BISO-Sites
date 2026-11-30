import type { Models } from "@repo/api";
import type {
  BigEventStatus,
  CheckinAction,
  CheckinMethod,
  ContentKind,
  DeliveryChannel,
  DeliveryKind,
  DeliveryStatus,
  GroupKind,
  GroupLeg,
  LinkMethod,
  MessageKind,
  MessageStatus,
  SuggestionReason,
} from "./tables";

export interface BigEventRow extends Models.Row {
  auto_bus_assigned: boolean | null;
  auto_bus_moved: boolean | null;
  auto_departure_reminder: boolean | null;
  auto_texts: string | null;
  bus_lists_published_at: string | null;
  bus_lists_published_by: string | null;
  campus_id: string;
  checklist_membership: boolean | null;
  checklist_ticket: boolean | null;
  created_by: string | null;
  department_id: string | null;
  ends_at: string;
  group_checkin_enabled: boolean | null;
  hero_image_url: string | null;
  name_en: string | null;
  name_no: string;
  place_address: string | null;
  place_name: string | null;
  slug: string;
  starts_at: string;
  status: BigEventStatus | null;
  travel_enabled: boolean | null;
}

export interface BigEventParticipantRow extends Models.Row {
  big_event_id: string;
  bus_notice_due_at: string | null;
  bus_notified_at: string | null;
  campus_id: string | null;
  connect_nonce: string | null;
  connect_reminded_at: string | null;
  connect_sent_at: string | null;
  connect_token_hash: string | null;
  dismissed_user_id: string | null;
  first_name: string;
  last_import_id: string | null;
  last_name: string | null;
  link_method: LinkMethod | null;
  linked_at: string | null;
  membership_checked_at: string | null;
  membership_valid: boolean | null;
  phone: string | null;
  room_size: number | null;
  suggested_reason: SuggestionReason | null;
  suggested_user_id: string | null;
  ticket_category: string | null;
  ticket_email: string | null;
  ticket_ref: string | null;
  user_id: string | null;
}

export interface BigEventGroupRow extends Models.Row {
  big_event_id: string;
  booking_participant_id: string | null;
  campus_id: string | null;
  capacity: number | null;
  contact_name: string | null;
  contact_phone: string | null;
  contact_user_id: string | null;
  home_arrival_note: string | null;
  home_bus_id: string | null;
  home_departs_at: string | null;
  home_maps_url: string | null;
  home_meeting_point: string | null;
  home_reminder_sent_at: string | null;
  kind: GroupKind;
  name: string;
  note: string | null;
  out_bus_id: string | null;
  out_departs_at: string | null;
  out_maps_url: string | null;
  out_meeting_point: string | null;
  out_reminder_sent_at: string | null;
  room_number: string | null;
  source_key: string | null;
}

export interface BigEventGroupMemberRow extends Models.Row {
  assigned_at: string | null;
  big_event_id: string;
  group_id: string;
  leg: GroupLeg | null;
  participant_id: string;
  pinned: boolean | null;
}

export interface BigEventDeliveryRow extends Models.Row {
  attempts: number | null;
  big_event_id: string;
  channel: DeliveryChannel;
  claimed_at: string | null;
  claimed_by: string | null;
  kind: DeliveryKind;
  last_error: string | null;
  message_id: string | null;
  participant_ids: string[] | null;
  scheduled_for: string | null;
  sent_at: string | null;
  status: DeliveryStatus | null;
  to_address: string | null;
}

export interface BigEventMessageRow extends Models.Row {
  also_sms: boolean | null;
  audience: string | null;
  big_event_id: string;
  body_en: string | null;
  body_no: string | null;
  campus_ids: string[] | null;
  created_by: string | null;
  email_count: number | null;
  failed_count: number | null;
  important: boolean | null;
  kind: MessageKind;
  leg: GroupLeg | null;
  pinned: boolean | null;
  push_count: number | null;
  recipients: number | null;
  scheduled_at: string | null;
  sent_at: string | null;
  sms_count: number | null;
  status: MessageStatus | null;
  title_en: string | null;
  title_no: string | null;
}

export interface BigEventMessageRecipientRow extends Models.Row {
  big_event_id: string;
  email: boolean | null;
  message_id: string;
  participant_id: string;
  push: boolean | null;
  pushed_at: string | null;
  sms: boolean | null;
  user_id: string | null;
  vars: string | null;
}

export interface BigEventContentRow extends Models.Row {
  auto_lang: "no" | "en" | null;
  big_event_id: string;
  body_en: string | null;
  body_no: string | null;
  email: string | null;
  emergency: boolean | null;
  ends_at: string | null;
  kind: ContentKind;
  name: string | null;
  note_en: string | null;
  note_no: string | null;
  phone: string | null;
  place_en: string | null;
  place_no: string | null;
  sort: number | null;
  starts_at: string | null;
  title_en: string | null;
  title_no: string | null;
  updated_by: string | null;
  url: string | null;
}

export interface BigEventCheckinRow extends Models.Row {
  action: CheckinAction;
  at: string;
  big_event_id: string;
  by_user_id: string;
  group_id: string;
  leg: GroupLeg;
  method: CheckinMethod;
  participant_id: string;
}

export interface BigEventCheckinGrantRow extends Models.Row {
  big_event_id: string;
  bus_ids: string[] | null;
  email: string;
  expires_at: string | null;
  granted_by: string;
  invited_at: string | null;
  name: string | null;
  revoked_at: string | null;
  user_id: string;
}
