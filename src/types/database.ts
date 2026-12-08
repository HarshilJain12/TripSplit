/**
 * Hand-written types for the Supabase public schema (migrations 0001–0008).
 * Keep in sync with supabase/migrations/*.sql. When the Supabase CLI is
 * available, replace with `supabase gen types typescript` output.
 */
import type {
  GroupOffset,
  LayoutOffset,
  LocationGroup as LocationGroupRow,
  Leg as LegRow,
  RouteSection,
  RouteSnapshot,
  Stop as StopRow,
  StopStatus,
  StopType,
  TransportMode,
} from '@/domain/route'

export type TripRole = 'admin' | 'member'
export type TripStatus = 'planning' | 'ongoing' | 'completed'
export type MemberStatus = 'active' | 'left'

type ProfileRow = {
  id: string
  display_name: string
  created_at: string
  updated_at: string
}

type TripRow = {
  id: string
  name: string
  origin_label: string
  destination_label: string
  return_label: string | null
  start_date: string // 'YYYY-MM-DD'
  end_date: string
  timezone: string
  currency_code: string
  status: TripStatus
  budget_minor: number | null
  join_code: string
  join_enabled: boolean
  created_by: string
  closed_at: string | null
  /** Phase 6: when an admin actually started the trip (planning -> ongoing). */
  started_at: string | null
  /** Phase 8 (0010): trip_members.id of the admin who closed it (no FK). */
  closed_by?: string | null
  /** Phase 8 (0010): last reopen. */
  reopened_at?: string | null
  version: number
  created_at: string
  updated_at: string
}

type TripMemberRow = {
  id: string
  trip_id: string
  user_id: string
  role: TripRole
  status: MemberStatus
  joined_at: string
  participates_from: string
  participates_until: string | null
  /** Phase 6: optional stops where they join / leave the group (same trip only). */
  join_stop_id: string | null
  leave_stop_id: string | null
  /** Who last set the official window; null = still the system default. */
  participation_set_by: string | null
  participation_set_at: string | null
  created_at: string
  updated_at: string
}

export type ExpenseCategory = 'stay' | 'food' | 'transport' | 'activities' | 'shopping' | 'other'
export type SplitMethod = 'equal' | 'exact'
export type ExpenseClassification = 'regular' | 'fixed_advance'

/** Phase 7 (0008). Money is integer minor units. */
export type ExpenseRow = {
  id: string
  trip_id: string
  title: string
  amount_minor: number
  category: ExpenseCategory
  occurred_at: string
  /** fixed_advance only: when the prepaid thing is used. */
  service_at: string | null
  classification: ExpenseClassification
  split_method: SplitMethod
  /** trip_members ids */
  paid_by: string
  recorded_by: string
  stop_id: string | null
  leg_id: string | null
  /** Name of the stop / "A → B" when last saved (kept if the stop is deleted). */
  context_label: string | null
  notes: string | null
  override_by: string | null
  override_reason: string | null
  deleted_at: string | null
  version: number
  created_at: string
  updated_at: string
}

export type ExpenseAllocationRow = {
  expense_id: string
  member_id: string
  trip_id: string
  amount_minor: number
  created_at: string
}

type ExpenseWriteArgs = {
  p_title: string
  p_amount_minor: number
  p_category: ExpenseCategory
  p_occurred_at: string
  p_paid_by: string
  p_split_method: SplitMethod
  /** [{member_id, amount_minor?}] — amounts are used for exact splits only. */
  p_allocations: { member_id: string; amount_minor?: number }[]
  p_classification?: ExpenseClassification
  p_service_at?: string | null
  p_stop_id?: string | null
  p_leg_id?: string | null
  p_notes?: string | null
  p_override?: boolean
  p_override_reason?: string | null
}

export type PreviewTripRow = {
  trip_id: string
  trip_name: string
  origin: string
  destination: string
  start_date: string
  end_date: string
  trip_status: TripStatus
  active_members: number
  already_member: boolean
  host_name: string
}

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: ProfileRow
        // Clients may only update display_name (column grant); rows are created by trigger.
        Insert: never
        Update: { display_name?: string }
        Relationships: []
      }
      trips: {
        Row: TripRow
        // Created only via the create_trip RPC.
        Insert: never
        Update: {
          name?: string
          origin_label?: string
          destination_label?: string
          return_label?: string | null
          start_date?: string
          end_date?: string
          timezone?: string
          budget_minor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: 'trips_created_by_fkey'
            columns: ['created_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      // Phase 3 (migration 0003). Clients may UPDATE only the listed columns; every
      // structural change goes through an RPC (see Functions below).
      stops: {
        Row: StopRow
        Insert: never
        Update: {
          name?: string
          node_type?: StopType
          subtype?: string | null
          notes?: string | null
          arrival_at?: string | null
          departure_at?: string | null
          status?: StopStatus
          // Phase 5 (migration 0005)
          arrival_time_tbd?: boolean
          departure_time_tbd?: boolean
          schedule_tentative?: boolean
        }
        Relationships: []
      }
      legs: {
        Row: LegRow
        Insert: never
        Update: {
          mode?: TransportMode
          notes?: string | null
          departure_at?: string | null
          arrival_at?: string | null
          departure_time_tbd?: boolean
          arrival_time_tbd?: boolean
        }
        Relationships: []
      }
      stop_layout: { Row: LayoutOffset & { trip_id: string }; Insert: never; Update: never; Relationships: [] }
      // Phase 4 (migration 0004). Only name/notes are client-updatable; membership is stops.group_id (RPC only).
      location_groups: {
        Row: LocationGroupRow
        Insert: never
        Update: { name?: string; notes?: string | null }
        Relationships: []
      }
      group_layout: { Row: GroupOffset & { trip_id: string }; Insert: never; Update: never; Relationships: [] }
      trip_routes: { Row: { trip_id: string; revision: number }; Insert: never; Update: never; Relationships: [] }
      // Phase 7 (migration 0008). Read-only for clients: every write is an RPC.
      expenses: { Row: ExpenseRow; Insert: never; Update: never; Relationships: [] }
      expense_allocations: {
        Row: ExpenseAllocationRow
        Insert: never
        Update: never
        Relationships: [
          {
            foreignKeyName: 'expense_allocations_expense_fkey'
            columns: ['trip_id', 'expense_id']
            isOneToOne: false
            referencedRelation: 'expenses'
            referencedColumns: ['trip_id', 'id']
          },
        ]
      }
      trip_members: {
        Row: TripMemberRow
        // Changed only via RPCs (join_trip, set_member_role, set_member_participation).
        Insert: never
        Update: never
        Relationships: [
          {
            foreignKeyName: 'trip_members_trip_id_fkey'
            columns: ['trip_id']
            isOneToOne: false
            referencedRelation: 'trips'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'trip_members_user_id_fkey'
            columns: ['user_id']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: { [_ in never]: never }
    Functions: {
      create_trip: {
        Args: {
          p_name: string
          p_origin: string
          p_destination: string
          p_start_date: string
          p_end_date: string
          p_currency?: string
          p_timezone?: string
          p_return_label?: string | null
        }
        Returns: string
      }
      create_demo_trip: { Args: Record<string, never>; Returns: string }
      preview_trip: { Args: { p_code: string }; Returns: PreviewTripRow[] }
      join_trip: { Args: { p_code: string }; Returns: string }
      rotate_join_code: { Args: { p_trip_id: string }; Returns: string }
      set_join_enabled: { Args: { p_trip_id: string; p_enabled: boolean }; Returns: undefined }
      set_member_role: { Args: { p_member_id: string; p_role: TripRole }; Returns: undefined }
      set_member_participation: {
        Args: {
          p_member_id: string
          p_participates_from: string | null
          p_participates_until: string | null
          p_status: MemberStatus
        }
        Returns: undefined
      }
      set_trip_status: { Args: { p_trip_id: string; p_status: TripStatus }; Returns: undefined }
      // Phase 8 (migration 0010)
      trip_ledger_fingerprint: { Args: { p_trip_id: string }; Returns: string }
      close_trip: { Args: { p_trip_id: string; p_expected_fingerprint: string }; Returns: { status: 'completed'; closed_at: string } }
      reopen_trip: { Args: { p_trip_id: string }; Returns: { status: 'ongoing' } }
      // Phase 6 (migration 0006)
      start_trip: { Args: { p_trip_id: string }; Returns: string }
      set_participation: {
        Args: {
          p_member_id: string
          p_from: string
          p_until: string | null
          p_join_stop_id: string | null
          p_leave_stop_id: string | null
          p_expected_from: string
          p_expected_until: string | null
        }
        Returns: undefined
      }
      set_participants: {
        Args: { p_kind: 'stop' | 'leg'; p_id: string; p_mode: 'all' | 'selected'; p_add?: string[]; p_remove?: string[] }
        Returns: { mode: 'all' | 'selected'; ids: string[] }
      }
      update_stop_fields: {
        Args: { p_stop_id: string; p_changes: Record<string, unknown>; p_expected: Record<string, unknown> }
        Returns: { status: 'saved' } | { status: 'conflict'; fields: string[] }
      }
      update_leg_fields: {
        Args: { p_leg_id: string; p_changes: Record<string, unknown>; p_expected: Record<string, unknown> }
        Returns: { status: 'saved' } | { status: 'conflict'; fields: string[] }
      }
      // Phase 7 (migration 0008)
      create_expense: { Args: ExpenseWriteArgs & { p_trip_id: string; p_id?: string | null }; Returns: { id: string; version: number; duplicate: boolean } }
      update_expense: { Args: ExpenseWriteArgs & { p_expense_id: string; p_expected_version: number }; Returns: { id: string; version: number } }
      delete_expense: { Args: { p_expense_id: string; p_expected_version: number }; Returns: undefined }
      get_route: { Args: { p_trip_id: string }; Returns: RouteSnapshot }
      ensure_route: { Args: { p_trip_id: string }; Returns: { revision: number; created: boolean } }
      insert_stop: {
        Args: {
          p_trip_id: string
          p_expected_revision: number
          p_name: string
          p_type?: StopType
          p_subtype?: string | null
          p_section?: RouteSection | null
          p_after_stop_id?: string | null
          p_keep_info_on?: 'first' | 'second'
          p_group_id?: string | null
          p_new_group_name?: string | null
        }
        Returns: { stop_id: string; group_id: string | null; revision: number }
      }
      create_group: {
        Args: {
          p_trip_id: string
          p_expected_revision: number
          p_name: string
          p_first_stop_id: string
          p_last_stop_id?: string | null
          p_notes?: string | null
        }
        Returns: { group_id: string; revision: number }
      }
      set_stop_group: {
        Args: { p_trip_id: string; p_expected_revision: number; p_stop_id: string; p_group_id: string | null }
        Returns: { revision: number }
      }
      ungroup: {
        Args: { p_trip_id: string; p_expected_revision: number; p_group_id: string }
        Returns: { revision: number }
      }
      move_group: {
        Args: { p_trip_id: string; p_expected_revision: number; p_group_id: string; p_direction: 'earlier' | 'later' }
        Returns: { revision: number }
      }
      set_group_section: {
        Args: { p_trip_id: string; p_expected_revision: number; p_group_id: string; p_section: RouteSection }
        Returns: { revision: number }
      }
      set_group_position: {
        Args: { p_trip_id: string; p_group_id: string; p_dx: number; p_dy: number }
        Returns: undefined
      }
      delete_stop: {
        Args: { p_trip_id: string; p_expected_revision: number; p_stop_id: string }
        Returns: { revision: number }
      }
      move_stop: {
        Args: { p_trip_id: string; p_expected_revision: number; p_stop_id: string; p_direction: 'earlier' | 'later' }
        Returns: { revision: number }
      }
      set_stop_section: {
        Args: { p_trip_id: string; p_expected_revision: number; p_stop_id: string; p_section: RouteSection }
        Returns: { revision: number }
      }
      set_stop_positions: {
        Args: { p_trip_id: string; p_positions: { stop_id: string; dx: number; dy: number }[] }
        Returns: number
      }
      reset_layout: { Args: { p_trip_id: string }; Returns: number }
    }
    Enums: {
      trip_role: TripRole
      trip_status: TripStatus
      member_status: MemberStatus
    }
    CompositeTypes: { [_ in never]: never }
  }
}

export type Profile = ProfileRow
export type Trip = TripRow
export type TripMember = TripMemberRow
