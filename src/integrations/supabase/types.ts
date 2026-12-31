export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      activity_logs: {
        Row: {
          action: string
          created_at: string
          description: string
          entity_id: string | null
          entity_type: string
          id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          description?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          description?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      b25_homestay_profile: {
        Row: {
          address: string
          business_name: string
          id: boolean
          phone: string
          updated_at: string
          updated_by: string | null
          whatsapp: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          business_name: string
          id?: boolean
          phone?: string
          updated_at?: string
          updated_by?: string | null
          whatsapp?: string
        }
        Update: {
          address?: string
          business_name?: string
          id?: boolean
          phone?: string
          updated_at?: string
          updated_by?: string | null
          whatsapp?: string
        }
        Relationships: []
      }
      b25_homestay_profile_audit: {
        Row: {
          actor_id: string
          created_at: string
          id: number
          new_value: NonNullable<Json>
          old_value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          created_at?: string
          id?: never
          new_value: NonNullable<Json>
          old_value: NonNullable<Json>
        }
        Update: {
          actor_id?: string
          created_at?: string
          id?: never
          new_value?: NonNullable<Json>
          old_value?: NonNullable<Json>
        }
        Relationships: []
      }
      booking_owner_events: {
        Row: {
          action: string
          after_check_in: string | null
          after_check_out: string | null
          before_check_in: string | null
          before_check_out: string | null
          confirmed_number: string
          created_at: string
          id: string
          original_price_snapshot: number | null
          performed_by: string
          prior_status: Database["public"]["Enums"]["transaction_status"]
          reason: string
          received_amount_snapshot: number
          transaction_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          after_check_in?: string | null
          after_check_out?: string | null
          before_check_in?: string | null
          before_check_out?: string | null
          confirmed_number: string
          created_at?: string
          id?: string
          original_price_snapshot?: number | null
          performed_by: string
          prior_status: Database["public"]["Enums"]["transaction_status"]
          reason: string
          received_amount_snapshot: number
          transaction_id: string
        }
        Update: {
          action?: string
          after_check_in?: string | null
          after_check_out?: string | null
          before_check_in?: string | null
          before_check_out?: string | null
          confirmed_number?: string
          created_at?: string
          id?: string
          original_price_snapshot?: number | null
          performed_by?: string
          prior_status?: Database["public"]["Enums"]["transaction_status"]
          reason?: string
          received_amount_snapshot?: number
          transaction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "booking_owner_events_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      dashboard_turnover_targets: {
        Row: {
          bonus: number
          singleton: boolean
          standard: number
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          bonus: number
          singleton?: boolean
          standard: number
          updated_at?: string
          updated_by: string
        }
        Update: {
          bonus?: number
          singleton?: boolean
          standard?: number
          updated_at?: string
          updated_by?: string
        }
        Relationships: []
      }
      employee_account_status_events: {
        Row: {
          active: boolean
          actor_id: string
          created_at: string
          email_status: string
          employee_code: string
          employee_id: string
          employee_name: string
          id: string
          position: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active: boolean
          actor_id: string
          created_at?: string
          email_status?: string
          employee_code: string
          employee_id: string
          employee_name: string
          id?: string
          position: string
          user_id: string
        }
        Update: {
          active?: boolean
          actor_id?: string
          created_at?: string
          email_status?: string
          employee_code?: string
          employee_id?: string
          employee_name?: string
          id?: string
          position?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_account_status_events_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_profiles: {
        Row: {
          address: string
          birth_date: string | null
          birth_place: string
          created_at: string
          emergency_name: string
          emergency_phone: string
          emergency_relation: string
          employee_id: string
          gender: string
          nik: string
          phone: string
          photo_path: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          birth_date?: string | null
          birth_place?: string
          created_at?: string
          emergency_name?: string
          emergency_phone?: string
          emergency_relation?: string
          employee_id: string
          gender?: string
          nik?: string
          phone?: string
          photo_path?: string | null
          updated_at?: string
        }
        Update: {
          address?: string
          birth_date?: string | null
          birth_place?: string
          created_at?: string
          emergency_name?: string
          emergency_phone?: string
          emergency_relation?: string
          employee_id?: string
          gender?: string
          nik?: string
          phone?: string
          photo_path?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_profiles_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          active: boolean
          created_at: string
          deleted_at: string | null
          employee_id: string
          id: string
          name: string
          position: Database["public"]["Enums"]["employee_position"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          deleted_at?: string | null
          employee_id: string
          id?: string
          name: string
          position: Database["public"]["Enums"]["employee_position"]
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          deleted_at?: string | null
          employee_id?: string
          id?: string
          name?: string
          position?: Database["public"]["Enums"]["employee_position"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      finance_bank_accounts: {
        Row: {
          account_name: string
          account_number: string
          active: boolean
          bank_name: string
          created_at: string
          created_by: string
          id: string
          logo_key: string
        }
        ComputedFields: never
        Insert: {
          account_name: string
          account_number: string
          active?: boolean
          bank_name: string
          created_at?: string
          created_by: string
          id?: string
          logo_key?: string
        }
        Update: {
          account_name?: string
          account_number?: string
          active?: boolean
          bank_name?: string
          created_at?: string
          created_by?: string
          id?: string
          logo_key?: string
        }
        Relationships: []
      }
      finance_carry_remittance_offsets: {
        Row: {
          amount: number
          confirmed_at: string
          confirmed_by: string
          deposit_id: string
          opening_cash_after: number
          opening_cash_before: number
          receiving_session_id: string
          source_session_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          confirmed_at?: string
          confirmed_by: string
          deposit_id: string
          opening_cash_after: number
          opening_cash_before: number
          receiving_session_id: string
          source_session_id: string
        }
        Update: {
          amount?: number
          confirmed_at?: string
          confirmed_by?: string
          deposit_id?: string
          opening_cash_after?: number
          opening_cash_before?: number
          receiving_session_id?: string
          source_session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_carry_remittance_offsets_deposit_id_fkey"
            columns: ["deposit_id"]
            isOneToOne: true
            referencedRelation: "finance_deposits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_carry_remittance_offsets_receiving_session_id_fkey"
            columns: ["receiving_session_id"]
            isOneToOne: false
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_carry_remittance_offsets_source_session_id_fkey"
            columns: ["source_session_id"]
            isOneToOne: true
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_cash_sessions: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          closing_reason: string
          closing_snapshot: Json | null
          created_at: string
          id: string
          opened_at: string
          opened_by: string
          opening_cash: number
          opening_source_session_id: string | null
          operational_date: string
          status: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          closing_reason?: string
          closing_snapshot?: Json | null
          created_at?: string
          id?: string
          opened_at?: string
          opened_by: string
          opening_cash?: number
          opening_source_session_id?: string | null
          operational_date?: string
          status?: string
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          closing_reason?: string
          closing_snapshot?: Json | null
          created_at?: string
          id?: string
          opened_at?: string
          opened_by?: string
          opening_cash?: number
          opening_source_session_id?: string | null
          operational_date?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_cash_sessions_opening_source_session_id_fkey"
            columns: ["opening_source_session_id"]
            isOneToOne: false
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_charge_events: {
        Row: {
          amount: number
          commission_mode: string
          commission_per_room_amount: number
          commission_rate: number
          commission_recipient: string | null
          commission_rounding: string
          created_at: string
          id: string
          idempotency_key: string
          kind: string
          processed_by: string
          transaction_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          commission_mode: string
          commission_per_room_amount?: number
          commission_rate?: number
          commission_recipient?: string | null
          commission_rounding?: string
          created_at?: string
          id?: string
          idempotency_key: string
          kind: string
          processed_by: string
          transaction_id: string
        }
        Update: {
          amount?: number
          commission_mode?: string
          commission_per_room_amount?: number
          commission_rate?: number
          commission_recipient?: string | null
          commission_rounding?: string
          created_at?: string
          id?: string
          idempotency_key?: string
          kind?: string
          processed_by?: string
          transaction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_charge_events_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_closing_corrections: {
        Row: {
          corrected_by: string
          corrected_snapshot: NonNullable<Json>
          created_at: string
          original_allocation: NonNullable<Json>
          original_deposit: NonNullable<Json>
          reason: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          corrected_by: string
          corrected_snapshot: NonNullable<Json>
          created_at?: string
          original_allocation: NonNullable<Json>
          original_deposit: NonNullable<Json>
          reason: string
          session_id: string
        }
        Update: {
          corrected_by?: string
          corrected_snapshot?: NonNullable<Json>
          created_at?: string
          original_allocation?: NonNullable<Json>
          original_deposit?: NonNullable<Json>
          reason?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_closing_corrections_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_closing_count_audit: {
        Row: {
          actor_id: string
          cash_difference: number
          created_at: string
          expected_cash: number
          id: string
          physical_cash_count: number
          reason: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          cash_difference: number
          created_at?: string
          expected_cash: number
          id?: string
          physical_cash_count: number
          reason: string
          session_id: string
        }
        Update: {
          actor_id?: string
          cash_difference?: number
          created_at?: string
          expected_cash?: number
          id?: string
          physical_cash_count?: number
          reason?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_closing_count_audit_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_closing_identifiers: {
        Row: {
          closing_number: string | null
          created_at: string
          serial_no: number
          session_id: string
        }
        ComputedFields: never
        Insert: {
          closing_number?: never
          created_at?: string
          serial_no?: never
          session_id: string
        }
        Update: {
          closing_number?: never
          created_at?: string
          serial_no?: never
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_closing_identifiers_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_commission_configs: {
        Row: {
          created_at: string
          created_by: string
          effective_from: string
          id: string
          mode: string
          per_room_amount: number
          rate: number
          rounding_rule: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          effective_from?: string
          id?: string
          mode: string
          per_room_amount?: number
          rate?: number
          rounding_rule?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          effective_from?: string
          id?: string
          mode?: string
          per_room_amount?: number
          rate?: number
          rounding_rule?: string
        }
        Relationships: []
      }
      finance_commission_retro_adjustments: {
        Row: {
          approval_note: string
          cash_session_id: string
          commission_delta: number
          corrected_commission: number
          id: string
          original_commission: number
          payment_id: string
          rate: number
          recipient_user_id: string
          recorded_at: string
          rounding_rule: string
          transaction_id: string
        }
        ComputedFields: never
        Insert: {
          approval_note: string
          cash_session_id: string
          commission_delta: number
          corrected_commission: number
          id?: string
          original_commission: number
          payment_id: string
          rate: number
          recipient_user_id: string
          recorded_at?: string
          rounding_rule: string
          transaction_id: string
        }
        Update: {
          approval_note?: string
          cash_session_id?: string
          commission_delta?: number
          corrected_commission?: number
          id?: string
          original_commission?: number
          payment_id?: string
          rate?: number
          recipient_user_id?: string
          recorded_at?: string
          rounding_rule?: string
          transaction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_commission_retro_adjustments_cash_session_id_fkey"
            columns: ["cash_session_id"]
            isOneToOne: false
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_commission_retro_adjustments_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: true
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_commission_retro_adjustments_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_commission_session_reconciliation: {
        Row: {
          approved_note: string
          commission_rate: number
          created_at: string
          historical_commission: number
          payable_rounded: number
          raw_remainder: number
          session_id: string
          source_gross: number
          source_payment_count: number
          source_transaction_count: number
          total_unrounded: number
        }
        ComputedFields: never
        Insert: {
          approved_note: string
          commission_rate: number
          created_at?: string
          historical_commission: number
          payable_rounded: number
          raw_remainder: number
          session_id: string
          source_gross: number
          source_payment_count: number
          source_transaction_count: number
          total_unrounded: number
        }
        Update: {
          approved_note?: string
          commission_rate?: number
          created_at?: string
          historical_commission?: number
          payable_rounded?: number
          raw_remainder?: number
          session_id?: string
          source_gross?: number
          source_payment_count?: number
          source_transaction_count?: number
          total_unrounded?: number
        }
        Relationships: [
          {
            foreignKeyName: "finance_commission_session_reconciliation_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_deposits: {
        Row: {
          amount: number
          bank_account_id: string | null
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          decision_reason: string
          id: string
          idempotency_key: string
          method: string
          proof_ref: string
          session_id: string
          status: string
          submitted_by: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          bank_account_id?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          decision_reason?: string
          id?: string
          idempotency_key: string
          method: string
          proof_ref?: string
          session_id: string
          status?: string
          submitted_by: string
        }
        Update: {
          amount?: number
          bank_account_id?: string | null
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          decision_reason?: string
          id?: string
          idempotency_key?: string
          method?: string
          proof_ref?: string
          session_id?: string
          status?: string
          submitted_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_deposits_bank_account_id_fkey"
            columns: ["bank_account_id"]
            isOneToOne: false
            referencedRelation: "finance_bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_deposits_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_drawer_handoffs: {
        Row: {
          actual_amount: number | null
          allocation_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          created_by: string
          difference: number | null
          expected_amount: number
          id: string
          reason: string
          recipient_user_id: string
          source_session_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          actual_amount?: number | null
          allocation_id: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by: string
          difference?: number | null
          expected_amount: number
          id?: string
          reason?: string
          recipient_user_id: string
          source_session_id: string
          status?: string
        }
        Update: {
          actual_amount?: number | null
          allocation_id?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          created_by?: string
          difference?: number | null
          expected_amount?: number
          id?: string
          reason?: string
          recipient_user_id?: string
          source_session_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_drawer_handoffs_allocation_id_fkey"
            columns: ["allocation_id"]
            isOneToOne: true
            referencedRelation: "finance_session_allocations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_drawer_handoffs_source_session_id_fkey"
            columns: ["source_session_id"]
            isOneToOne: false
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_expense_changes: {
        Row: {
          actor_id: string
          after_snapshot: Json | null
          before_snapshot: NonNullable<Json>
          expense_id: string
          expense_number: string
          id: string
          operation: string
          reason: string
          recorded_at: string
          request_key: string
          request_payload: NonNullable<Json>
          session_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          after_snapshot?: Json | null
          before_snapshot: NonNullable<Json>
          expense_id: string
          expense_number: string
          id?: string
          operation: string
          reason: string
          recorded_at?: string
          request_key: string
          request_payload: NonNullable<Json>
          session_id: string
        }
        Update: {
          actor_id?: string
          after_snapshot?: Json | null
          before_snapshot?: NonNullable<Json>
          expense_id?: string
          expense_number?: string
          id?: string
          operation?: string
          reason?: string
          recorded_at?: string
          request_key?: string
          request_payload?: NonNullable<Json>
          session_id?: string
        }
        Relationships: []
      }
      finance_expense_option_aliases: {
        Row: {
          created_at: string
          created_by: string
          id: string
          kind: string
          old_name: string
          option_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          kind: string
          old_name: string
          option_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          old_name?: string
          option_id?: string
        }
        Relationships: []
      }
      finance_expense_options: {
        Row: {
          active: boolean
          created_at: string
          created_by: string
          id: string
          kind: string
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string
          id?: string
          kind: string
          name: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          name?: string
        }
        Relationships: []
      }
      finance_expenses: {
        Row: {
          amount: number
          category: string
          created_at: string
          expense_number: string | null
          id: string
          idempotency_key: string
          method: string
          note: string
          recorded_by: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          category: string
          created_at?: string
          expense_number?: string | null
          id?: string
          idempotency_key: string
          method: string
          note?: string
          recorded_by: string
          session_id: string
        }
        Update: {
          amount?: number
          category?: string
          created_at?: string
          expense_number?: string | null
          id?: string
          idempotency_key?: string
          method?: string
          note?: string
          recorded_by?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_expenses_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_payment_batch_idempotency: {
        Row: {
          created_at: string
          created_by: string
          operation: string
          payment_ids: NonNullable<Json>
          request_fingerprint: string
          request_idempotency_key: string
          transaction_id: string | null
          transaction_number: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          operation: string
          payment_ids?: NonNullable<Json>
          request_fingerprint: string
          request_idempotency_key: string
          transaction_id?: string | null
          transaction_number?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          operation?: string
          payment_ids?: NonNullable<Json>
          request_fingerprint?: string
          request_idempotency_key?: string
          transaction_id?: string | null
          transaction_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_payment_batch_idempotency_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_percentage_schedule_20261231: {
        Row: {
          activated_at: string
          activated_by: string
          original_commission: number
          original_count: number
          original_gross: number
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          activated_at?: string
          activated_by: string
          original_commission: number
          original_count: number
          original_gross: number
          singleton?: boolean
        }
        Update: {
          activated_at?: string
          activated_by?: string
          original_commission?: number
          original_count?: number
          original_gross?: number
          singleton?: boolean
        }
        Relationships: []
      }
      finance_refund_allocations: {
        Row: {
          adjusted_commission: number
          commission_delta: number
          created_at: string
          id: string
          original_commission: number
          payment_id: string
          refund_id: string
          refunded_amount: number
        }
        ComputedFields: never
        Insert: {
          adjusted_commission?: number
          commission_delta?: number
          created_at?: string
          id?: string
          original_commission?: number
          payment_id: string
          refund_id: string
          refunded_amount: number
        }
        Update: {
          adjusted_commission?: number
          commission_delta?: number
          created_at?: string
          id?: string
          original_commission?: number
          payment_id?: string
          refund_id?: string
          refunded_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "finance_refund_allocations_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_refund_allocations_refund_id_fkey"
            columns: ["refund_id"]
            isOneToOne: false
            referencedRelation: "finance_refunds"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_refunds: {
        Row: {
          amount: number
          commission_adjustment: number
          created_at: string
          created_by: string
          id: string
          idempotency_key: string
          original_payment_total: number
          reason: string
          refund_method: string
          source_session_id: string | null
          source_type: string
          transaction_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          commission_adjustment?: number
          created_at?: string
          created_by: string
          id?: string
          idempotency_key: string
          original_payment_total: number
          reason: string
          refund_method: string
          source_session_id?: string | null
          source_type: string
          transaction_id: string
        }
        Update: {
          amount?: number
          commission_adjustment?: number
          created_at?: string
          created_by?: string
          id?: string
          idempotency_key?: string
          original_payment_total?: number
          reason?: string
          refund_method?: string
          source_session_id?: string | null
          source_type?: string
          transaction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_refunds_source_session_id_fkey"
            columns: ["source_session_id"]
            isOneToOne: false
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_refunds_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_reservation_idempotency: {
        Row: {
          created_at: string
          created_by: string
          idempotency_key: string
          request_fingerprint: string
          transaction_id: string | null
          transaction_number: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          idempotency_key: string
          request_fingerprint: string
          transaction_id?: string | null
          transaction_number?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          idempotency_key?: string
          request_fingerprint?: string
          transaction_id?: string | null
          transaction_number?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_reservation_idempotency_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_session_allocations: {
        Row: {
          allocation_type: string
          amount: number
          created_at: string
          created_by: string
          id: string
          method: string
          recipient_user_id: string | null
          session_id: string
        }
        ComputedFields: never
        Insert: {
          allocation_type: string
          amount: number
          created_at?: string
          created_by: string
          id?: string
          method: string
          recipient_user_id?: string | null
          session_id: string
        }
        Update: {
          allocation_type?: string
          amount?: number
          created_at?: string
          created_by?: string
          id?: string
          method?: string
          recipient_user_id?: string | null
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_session_allocations_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_session_continuation_authorizations: {
        Row: {
          allowed_until: string
          owner_approval_note: string
          recorded_at: string
          session_id: string
        }
        ComputedFields: never
        Insert: {
          allowed_until: string
          owner_approval_note: string
          recorded_at?: string
          session_id: string
        }
        Update: {
          allowed_until?: string
          owner_approval_note?: string
          recorded_at?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_session_continuation_authorizations_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: true
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_settings: {
        Row: {
          id: boolean
          minimum_dp_mode: string
          minimum_dp_value: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          minimum_dp_mode?: string
          minimum_dp_value?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          minimum_dp_mode?: string
          minimum_dp_value?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      finance_training_assignments: {
        Row: {
          created_at: string
          created_by: string
          ends_on: string
          id: string
          label: string
          resolution_note: string
          resolved_at: string | null
          resolved_by: string | null
          starts_on: string
          status: string
          supervisor_user_id: string
          trainee_user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          ends_on: string
          id?: string
          label?: string
          resolution_note?: string
          resolved_at?: string | null
          resolved_by?: string | null
          starts_on: string
          status?: string
          supervisor_user_id: string
          trainee_user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          ends_on?: string
          id?: string
          label?: string
          resolution_note?: string
          resolved_at?: string | null
          resolved_by?: string | null
          starts_on?: string
          status?: string
          supervisor_user_id?: string
          trainee_user_id?: string
        }
        Relationships: []
      }
      finance_training_audit: {
        Row: {
          action: string
          assignment_id: string
          created_at: string
          details: NonNullable<Json>
          entity_id: string | null
          entity_type: string
          id: string
          label: string
          operator_id: string
          payment_id: string | null
          session_id: string
          supervisor_id: string
          transaction_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          assignment_id: string
          created_at?: string
          details?: NonNullable<Json>
          entity_id?: string | null
          entity_type: string
          id?: string
          label?: string
          operator_id: string
          payment_id?: string | null
          session_id: string
          supervisor_id: string
          transaction_id?: string | null
        }
        Update: {
          action?: string
          assignment_id?: string
          created_at?: string
          details?: NonNullable<Json>
          entity_id?: string | null
          entity_type?: string
          id?: string
          label?: string
          operator_id?: string
          payment_id?: string | null
          session_id?: string
          supervisor_id?: string
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_training_audit_assignment_id_fkey"
            columns: ["assignment_id"]
            isOneToOne: false
            referencedRelation: "finance_training_assignments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_training_audit_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: false
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_training_audit_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_training_audit_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      fnb_categories: {
        Row: {
          id: string
          name: string
          revision: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          name: string
          revision?: string
          updated_at?: string
          updated_by?: string
        }
        Update: {
          id?: string
          name?: string
          revision?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: []
      }
      fnb_menu_items: {
        Row: {
          category_id: string
          description: string
          id: string
          name: string
          photo_path: string | null
          price: number
          revision: string
          status: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          description?: string
          id?: string
          name: string
          photo_path?: string | null
          price: number
          revision?: string
          status?: string
          updated_at?: string
          updated_by?: string
        }
        Update: {
          category_id?: string
          description?: string
          id?: string
          name?: string
          photo_path?: string | null
          price?: number
          revision?: string
          status?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "fnb_menu_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "fnb_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_notes: {
        Row: {
          author_id: string | null
          author_name: string | null
          author_role: string | null
          body: string
          created_at: string | null
          guest_id: string
          id: string
          legacy: boolean
          note_type: string
        }
        ComputedFields: never
        Insert: {
          author_id?: string | null
          author_name?: string | null
          author_role?: string | null
          body: string
          created_at?: string | null
          guest_id: string
          id?: string
          legacy?: boolean
          note_type?: string
        }
        Update: {
          author_id?: string | null
          author_name?: string | null
          author_role?: string | null
          body?: string
          created_at?: string | null
          guest_id?: string
          id?: string
          legacy?: boolean
          note_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "guest_notes_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "guests"
            referencedColumns: ["id"]
          },
        ]
      }
      guest_profile_history: {
        Row: {
          actor_name: string | null
          actor_role: string | null
          changed_at: string
          changed_by: string | null
          field_name: string
          guest_id: string
          id: string
          new_value: string | null
          old_value: string | null
        }
        ComputedFields: never
        Insert: {
          actor_name?: string | null
          actor_role?: string | null
          changed_at?: string
          changed_by?: string | null
          field_name: string
          guest_id: string
          id?: string
          new_value?: string | null
          old_value?: string | null
        }
        Update: {
          actor_name?: string | null
          actor_role?: string | null
          changed_at?: string
          changed_by?: string | null
          field_name?: string
          guest_id?: string
          id?: string
          new_value?: string | null
          old_value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guest_profile_history_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "guests"
            referencedColumns: ["id"]
          },
        ]
      }
      guests: {
        Row: {
          address: string
          created_at: string
          email: string | null
          full_name: string
          id: string
          notes: string
          phone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address: string
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          notes?: string
          phone: string
          updated_at?: string
        }
        Update: {
          address?: string
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          notes?: string
          phone?: string
          updated_at?: string
        }
        Relationships: []
      }
      hk_issue_reports: {
        Row: {
          area: string | null
          category: string
          created_at: string
          description: string
          id: string
          priority: string
          reported_by: string
          reported_by_name: string
          room_id: string | null
          room_number: string | null
          status: string
          supply_id: string | null
        }
        ComputedFields: never
        Insert: {
          area?: string | null
          category: string
          created_at?: string
          description: string
          id?: string
          priority: string
          reported_by: string
          reported_by_name: string
          room_id?: string | null
          room_number?: string | null
          status?: string
          supply_id?: string | null
        }
        Update: {
          area?: string | null
          category?: string
          created_at?: string
          description?: string
          id?: string
          priority?: string
          reported_by?: string
          reported_by_name?: string
          room_id?: string | null
          room_number?: string | null
          status?: string
          supply_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hk_issue_reports_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hk_issue_reports_supply_id_fkey"
            columns: ["supply_id"]
            isOneToOne: false
            referencedRelation: "hk_supply_items"
            referencedColumns: ["id"]
          },
        ]
      }
      hk_linen_inspections: {
        Row: {
          answers: NonNullable<Json>
          choice: string
          cleaning_history_id: string
          id: string
          inspected_at: string
          maintenance_id: string | null
          performed_by: string
          performed_by_name: string
          previous_change_at: string | null
          result: string
          room_id: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          choice: string
          cleaning_history_id: string
          id: string
          inspected_at?: string
          maintenance_id?: string | null
          performed_by: string
          performed_by_name: string
          previous_change_at?: string | null
          result: string
          room_id: string
        }
        Update: {
          answers?: NonNullable<Json>
          choice?: string
          cleaning_history_id?: string
          id?: string
          inspected_at?: string
          maintenance_id?: string | null
          performed_by?: string
          performed_by_name?: string
          previous_change_at?: string | null
          result?: string
          room_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "hk_linen_inspections_cleaning_history_id_fkey"
            columns: ["cleaning_history_id"]
            isOneToOne: false
            referencedRelation: "housekeeping_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hk_linen_inspections_maintenance_id_fkey"
            columns: ["maintenance_id"]
            isOneToOne: false
            referencedRelation: "housekeeping_maintenance"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hk_linen_inspections_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      hk_linen_policy_config: {
        Row: {
          enforce_ready: boolean
          singleton: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          enforce_ready?: boolean
          singleton?: boolean
          updated_at?: string
        }
        Update: {
          enforce_ready?: boolean
          singleton?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      hk_operational_events: {
        Row: {
          action: string
          actor_id: string
          actor_name: string
          balance_after: number | null
          balance_before: number | null
          created_at: string
          issue_id: string | null
          minimum_after: number | null
          minimum_before: number | null
          note: string
          request_id: string
          request_payload: NonNullable<Json>
          status_after: string | null
          status_before: string | null
          supply_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          actor_name: string
          balance_after?: number | null
          balance_before?: number | null
          created_at?: string
          issue_id?: string | null
          minimum_after?: number | null
          minimum_before?: number | null
          note: string
          request_id: string
          request_payload: NonNullable<Json>
          status_after?: string | null
          status_before?: string | null
          supply_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string
          actor_name?: string
          balance_after?: number | null
          balance_before?: number | null
          created_at?: string
          issue_id?: string | null
          minimum_after?: number | null
          minimum_before?: number | null
          note?: string
          request_id?: string
          request_payload?: NonNullable<Json>
          status_after?: string | null
          status_before?: string | null
          supply_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "hk_operational_events_issue_id_fkey"
            columns: ["issue_id"]
            isOneToOne: false
            referencedRelation: "hk_issue_reports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "hk_operational_events_supply_id_fkey"
            columns: ["supply_id"]
            isOneToOne: false
            referencedRelation: "hk_supply_items"
            referencedColumns: ["id"]
          },
        ]
      }
      hk_supply_items: {
        Row: {
          id: string
          minimum: number | null
          name: string
          quantity: number
          unit: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          minimum?: number | null
          name: string
          quantity: number
          unit: string
        }
        Update: {
          id?: string
          minimum?: number | null
          name?: string
          quantity?: number
          unit?: string
        }
        Relationships: []
      }
      housekeeping_checklists: {
        Row: {
          ashtray_ok: boolean
          ashtray_reason: string
          created_at: string
          exhaust_fan_ok: boolean
          exhaust_fan_reason: string
          fan_ok: boolean
          fan_reason: string
          housekeeping_history_id: string
          id: string
          issue_note: string
          mineral_water_ok: boolean
          mineral_water_reason: string
          performed_by: string
          performed_by_name: string
          result: string
          room_id: string
          tissue_ok: boolean
          tissue_reason: string
          towel_ok: boolean
          towel_reason: string
          transaction_id: string | null
          tv_remote_ok: boolean
          tv_remote_reason: string
        }
        ComputedFields: never
        Insert: {
          ashtray_ok: boolean
          ashtray_reason?: string
          created_at?: string
          exhaust_fan_ok: boolean
          exhaust_fan_reason?: string
          fan_ok: boolean
          fan_reason?: string
          housekeeping_history_id: string
          id?: string
          issue_note?: string
          mineral_water_ok: boolean
          mineral_water_reason?: string
          performed_by: string
          performed_by_name: string
          result: string
          room_id: string
          tissue_ok: boolean
          tissue_reason?: string
          towel_ok: boolean
          towel_reason?: string
          transaction_id?: string | null
          tv_remote_ok: boolean
          tv_remote_reason?: string
        }
        Update: {
          ashtray_ok?: boolean
          ashtray_reason?: string
          created_at?: string
          exhaust_fan_ok?: boolean
          exhaust_fan_reason?: string
          fan_ok?: boolean
          fan_reason?: string
          housekeeping_history_id?: string
          id?: string
          issue_note?: string
          mineral_water_ok?: boolean
          mineral_water_reason?: string
          performed_by?: string
          performed_by_name?: string
          result?: string
          room_id?: string
          tissue_ok?: boolean
          tissue_reason?: string
          towel_ok?: boolean
          towel_reason?: string
          transaction_id?: string | null
          tv_remote_ok?: boolean
          tv_remote_reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "housekeeping_checklists_housekeeping_history_id_fkey"
            columns: ["housekeeping_history_id"]
            isOneToOne: false
            referencedRelation: "housekeeping_history"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "housekeeping_checklists_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "housekeeping_checklists_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      housekeeping_history: {
        Row: {
          action: string
          created_at: string
          from_status: Database["public"]["Enums"]["room_status"]
          id: string
          job_id: string | null
          job_number: string | null
          note: string
          performed_by: string
          performed_by_name: string
          room_id: string
          to_status: Database["public"]["Enums"]["room_status"]
          transaction_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          from_status: Database["public"]["Enums"]["room_status"]
          id?: string
          job_id?: string | null
          job_number?: string | null
          note?: string
          performed_by: string
          performed_by_name: string
          room_id: string
          to_status: Database["public"]["Enums"]["room_status"]
          transaction_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          from_status?: Database["public"]["Enums"]["room_status"]
          id?: string
          job_id?: string | null
          job_number?: string | null
          note?: string
          performed_by?: string
          performed_by_name?: string
          room_id?: string
          to_status?: Database["public"]["Enums"]["room_status"]
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "housekeeping_history_job_identity_fkey"
            columns: ["job_id", "job_number"]
            isOneToOne: false
            referencedRelation: "housekeeping_jobs"
            referencedColumns: ["id", "job_number"]
          },
          {
            foreignKeyName: "housekeeping_history_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "housekeeping_history_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      housekeeping_jobs: {
        Row: {
          created_at: string
          created_by: string
          created_by_name: string
          id: string
          job_number: string
          room_id: string
          source_transfer_event_id: string | null
          transaction_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          created_by_name: string
          id?: string
          job_number?: string
          room_id: string
          source_transfer_event_id?: string | null
          transaction_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          created_by_name?: string
          id?: string
          job_number?: string
          room_id?: string
          source_transfer_event_id?: string | null
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "housekeeping_jobs_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "housekeeping_jobs_source_transfer_event_id_fkey"
            columns: ["source_transfer_event_id"]
            isOneToOne: true
            referencedRelation: "room_transfer_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "housekeeping_jobs_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: true
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      housekeeping_maintenance: {
        Row: {
          created_at: string
          id: string
          location_code: string
          note: string
          operational_date: string
          performed_at: string
          performed_by: string
          performed_by_name: string
          recorded_by: string
          recorded_by_name: string
          room_id: string | null
          work_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          location_code: string
          note?: string
          operational_date?: string
          performed_at?: string
          performed_by: string
          performed_by_name: string
          recorded_by: string
          recorded_by_name: string
          room_id?: string | null
          work_type: string
        }
        Update: {
          created_at?: string
          id?: string
          location_code?: string
          note?: string
          operational_date?: string
          performed_at?: string
          performed_by?: string
          performed_by_name?: string
          recorded_by?: string
          recorded_by_name?: string
          room_id?: string | null
          work_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "housekeeping_maintenance_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      housekeeping_transaction_resolutions: {
        Row: {
          checkout_activity_log_id: string
          created_at: string
          evidence_ref: string
          id: string
          reason: string
          resolved_by: string
          room_id: string
          transaction_id: string
        }
        ComputedFields: never
        Insert: {
          checkout_activity_log_id: string
          created_at?: string
          evidence_ref: string
          id?: string
          reason: string
          resolved_by: string
          room_id: string
          transaction_id: string
        }
        Update: {
          checkout_activity_log_id?: string
          created_at?: string
          evidence_ref?: string
          id?: string
          reason?: string
          resolved_by?: string
          room_id?: string
          transaction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "housekeeping_transaction_resoluti_checkout_activity_log_id_fkey"
            columns: ["checkout_activity_log_id"]
            isOneToOne: false
            referencedRelation: "activity_logs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "housekeeping_transaction_resolutions_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "housekeeping_transaction_resolutions_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      operational_announcements: {
        Row: {
          body: string
          created_at: string
          created_by: string
          id: string
          updated_at: string
          updated_by: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by?: string
          id?: string
          updated_at?: string
          updated_by?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string
          id?: string
          updated_at?: string
          updated_by?: string
        }
        Relationships: []
      }
      operational_calendar: {
        Row: {
          calendar_date: string
          event_type: string | null
          holiday_name: string | null
          is_national_holiday: boolean
          override_reason: string | null
          owner_override: string | null
          source_name: string | null
          source_reference: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          calendar_date: string
          event_type?: string | null
          holiday_name?: string | null
          is_national_holiday?: boolean
          override_reason?: string | null
          owner_override?: string | null
          source_name?: string | null
          source_reference?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          calendar_date?: string
          event_type?: string | null
          holiday_name?: string | null
          is_national_holiday?: boolean
          override_reason?: string | null
          owner_override?: string | null
          source_name?: string | null
          source_reference?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      owner_booking_completion_audit: {
        Row: {
          actor_id: string
          actual_check_in: string
          actual_check_out: string
          after_snapshot: NonNullable<Json>
          base_due: number
          before_snapshot: NonNullable<Json>
          charge_due: number
          evidence_reference: string
          gross_paid: number
          id: string
          reason: string
          recorded_at: string
          refunded: number
          request_key: string
          request_payload: NonNullable<Json>
          room_id: string
          transaction_id: string
          transaction_number: string
        }
        ComputedFields: never
        Insert: {
          actor_id: string
          actual_check_in: string
          actual_check_out: string
          after_snapshot: NonNullable<Json>
          base_due: number
          before_snapshot: NonNullable<Json>
          charge_due: number
          evidence_reference: string
          gross_paid: number
          id?: string
          reason: string
          recorded_at?: string
          refunded: number
          request_key: string
          request_payload: NonNullable<Json>
          room_id: string
          transaction_id: string
          transaction_number: string
        }
        Update: {
          actor_id?: string
          actual_check_in?: string
          actual_check_out?: string
          after_snapshot?: NonNullable<Json>
          base_due?: number
          before_snapshot?: NonNullable<Json>
          charge_due?: number
          evidence_reference?: string
          gross_paid?: number
          id?: string
          reason?: string
          recorded_at?: string
          refunded?: number
          request_key?: string
          request_payload?: NonNullable<Json>
          room_id?: string
          transaction_id?: string
          transaction_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "owner_booking_completion_audit_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: true
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      package_price_history: {
        Row: {
          changed_at: string
          changed_by: string | null
          id: string
          new_price: number
          old_price: number
          package_id: string
          price_type: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_price: number
          old_price: number
          package_id: string
          price_type: string
          reason?: string
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          id?: string
          new_price?: number
          old_price?: number
          package_id?: string
          price_type?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "package_price_history_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
        ]
      }
      package_room_type_prices: {
        Row: {
          created_at: string
          id: string
          package_id: string
          pricing_group: string
          updated_at: string
          weekday_price: number
          weekend_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          package_id: string
          pricing_group: string
          updated_at?: string
          weekday_price: number
          weekend_price: number
        }
        Update: {
          created_at?: string
          id?: string
          package_id?: string
          pricing_group?: string
          updated_at?: string
          weekday_price?: number
          weekend_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "package_room_type_prices_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
        ]
      }
      packages: {
        Row: {
          active: boolean
          checkin_end_time: string | null
          checkin_start_time: string | null
          checkout_time: string | null
          created_at: string
          description: string
          duration_minutes: number
          id: string
          name: string
          price: number
          slot_start_time: string | null
          time_mode: string | null
          updated_at: string
          weekday_price: number
          weekend_price: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          checkin_end_time?: string | null
          checkin_start_time?: string | null
          checkout_time?: string | null
          created_at?: string
          description?: string
          duration_minutes: number
          id?: string
          name: string
          price: number
          slot_start_time?: string | null
          time_mode?: string | null
          updated_at?: string
          weekday_price: number
          weekend_price: number
        }
        Update: {
          active?: boolean
          checkin_end_time?: string | null
          checkin_start_time?: string | null
          checkout_time?: string | null
          created_at?: string
          description?: string
          duration_minutes?: number
          id?: string
          name?: string
          price?: number
          slot_start_time?: string | null
          time_mode?: string | null
          updated_at?: string
          weekday_price?: number
          weekend_price?: number
        }
        Relationships: []
      }
      payment_receipts: {
        Row: {
          id: string
          issued_at: string
          outstanding_at_issue: number
          payment_amount: number
          payment_id: string
          payment_status_at_issue: string
          receipt_kind: string
          receipt_snapshot: NonNullable<Json>
          schema_version: number
          served_by: string
          snapshot_hash: string | null
          template_snapshot: NonNullable<Json>
          template_version_id: string | null
          total_paid_at_issue: number
          transaction_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          issued_at?: string
          outstanding_at_issue: number
          payment_amount: number
          payment_id: string
          payment_status_at_issue: string
          receipt_kind: string
          receipt_snapshot: NonNullable<Json>
          schema_version?: number
          served_by: string
          snapshot_hash?: string | null
          template_snapshot: NonNullable<Json>
          template_version_id?: string | null
          total_paid_at_issue: number
          transaction_id: string
        }
        Update: {
          id?: string
          issued_at?: string
          outstanding_at_issue?: number
          payment_amount?: number
          payment_id?: string
          payment_status_at_issue?: string
          receipt_kind?: string
          receipt_snapshot?: NonNullable<Json>
          schema_version?: number
          served_by?: string
          snapshot_hash?: string | null
          template_snapshot?: NonNullable<Json>
          template_version_id?: string | null
          total_paid_at_issue?: number
          transaction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_receipts_payment_id_fkey"
            columns: ["payment_id"]
            isOneToOne: true
            referencedRelation: "payments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_receipts_template_version_id_fkey"
            columns: ["template_version_id"]
            isOneToOne: false
            referencedRelation: "receipt_template_versions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_receipts_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          cash_session_id: string | null
          charge_event_id: string | null
          commission_amount: number | null
          commission_mode: string | null
          commission_per_room_amount: number | null
          commission_rate: number | null
          commission_recipient: string | null
          commission_rounding: string | null
          created_at: string
          id: string
          idempotency_key: string | null
          kind: string
          method: string
          recorded_by: string
          transaction_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          cash_session_id?: string | null
          charge_event_id?: string | null
          commission_amount?: number | null
          commission_mode?: string | null
          commission_per_room_amount?: number | null
          commission_rate?: number | null
          commission_recipient?: string | null
          commission_rounding?: string | null
          created_at?: string
          id?: string
          idempotency_key?: string | null
          kind: string
          method: string
          recorded_by?: string
          transaction_id: string
        }
        Update: {
          amount?: number
          cash_session_id?: string | null
          charge_event_id?: string | null
          commission_amount?: number | null
          commission_mode?: string | null
          commission_per_room_amount?: number | null
          commission_rate?: number | null
          commission_recipient?: string | null
          commission_rounding?: string | null
          created_at?: string
          id?: string
          idempotency_key?: string | null
          kind?: string
          method?: string
          recorded_by?: string
          transaction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_cash_session_id_fkey"
            columns: ["cash_session_id"]
            isOneToOne: false
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_charge_event_id_fkey"
            columns: ["charge_event_id"]
            isOneToOne: false
            referencedRelation: "finance_charge_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      receipt_print_requests: {
        Row: {
          copy_label: string
          error_code: string | null
          error_message: string | null
          id: string
          idempotency_key: string
          physical_confirmed_at: string | null
          print_no: number
          printer_target: string | null
          receipt_id: string
          requested_at: string
          requested_by: string
          status: string
        }
        ComputedFields: never
        Insert: {
          copy_label?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          idempotency_key: string
          physical_confirmed_at?: string | null
          print_no: number
          printer_target?: string | null
          receipt_id: string
          requested_at?: string
          requested_by: string
          status?: string
        }
        Update: {
          copy_label?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          idempotency_key?: string
          physical_confirmed_at?: string | null
          print_no?: number
          printer_target?: string | null
          receipt_id?: string
          requested_at?: string
          requested_by?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "receipt_print_requests_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: false
            referencedRelation: "payment_receipts"
            referencedColumns: ["id"]
          },
        ]
      }
      receipt_template_versions: {
        Row: {
          blocks: NonNullable<Json>
          created_at: string
          created_by: string | null
          footer_config: NonNullable<Json>
          header_config: NonNullable<Json>
          id: string
          language: string
          paper_width_mm: number
          preset: string
          published_at: string | null
          status: string
          template_kind: string
          version: number
        }
        ComputedFields: never
        Insert: {
          blocks: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          footer_config?: NonNullable<Json>
          header_config?: NonNullable<Json>
          id?: string
          language?: string
          paper_width_mm?: number
          preset: string
          published_at?: string | null
          status?: string
          template_kind: string
          version: number
        }
        Update: {
          blocks?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          footer_config?: NonNullable<Json>
          header_config?: NonNullable<Json>
          id?: string
          language?: string
          paper_width_mm?: number
          preset?: string
          published_at?: string | null
          status?: string
          template_kind?: string
          version?: number
        }
        Relationships: []
      }
      reservation_offer_events: {
        Row: {
          actor_id: string | null
          id: number
          occurred_at: string
          offer_id: string
          reason: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          id?: never
          occurred_at?: string
          offer_id: string
          reason?: string | null
          status: string
        }
        Update: {
          actor_id?: string | null
          id?: never
          occurred_at?: string
          offer_id?: string
          reason?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_offer_events_offer_id_fkey"
            columns: ["offer_id"]
            isOneToOne: false
            referencedRelation: "reservation_offers"
            referencedColumns: ["id"]
          },
        ]
      }
      reservation_offers: {
        Row: {
          booking_key: string
          cancelled_at: string | null
          cancelled_by: string | null
          check_in_at: string
          check_out_at: string
          converted_at: string | null
          created_at: string
          created_by: string
          day_mode: string
          failed_at: string | null
          guest_count: number
          guest_id: string
          guest_phone_canonical: string
          guest_request: string | null
          id: string
          minimum_dp: number
          minimum_dp_mode: string
          minimum_dp_value: number
          package_id: string
          package_name: string
          reason: string | null
          request_fingerprint: string
          room_id: string
          room_number: string
          room_type: string
          sent_marked_at: string | null
          sent_marked_by: string | null
          status: string
          total: number
          transaction_id: string | null
        }
        ComputedFields: never
        Insert: {
          booking_key?: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          check_in_at: string
          check_out_at: string
          converted_at?: string | null
          created_at?: string
          created_by: string
          day_mode: string
          failed_at?: string | null
          guest_count?: number
          guest_id: string
          guest_phone_canonical: string
          guest_request?: string | null
          id: string
          minimum_dp: number
          minimum_dp_mode: string
          minimum_dp_value: number
          package_id: string
          package_name: string
          reason?: string | null
          request_fingerprint: string
          room_id: string
          room_number: string
          room_type: string
          sent_marked_at?: string | null
          sent_marked_by?: string | null
          status?: string
          total: number
          transaction_id?: string | null
        }
        Update: {
          booking_key?: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          check_in_at?: string
          check_out_at?: string
          converted_at?: string | null
          created_at?: string
          created_by?: string
          day_mode?: string
          failed_at?: string | null
          guest_count?: number
          guest_id?: string
          guest_phone_canonical?: string
          guest_request?: string | null
          id?: string
          minimum_dp?: number
          minimum_dp_mode?: string
          minimum_dp_value?: number
          package_id?: string
          package_name?: string
          reason?: string | null
          request_fingerprint?: string
          room_id?: string
          room_number?: string
          room_type?: string
          sent_marked_at?: string | null
          sent_marked_by?: string | null
          status?: string
          total?: number
          transaction_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reservation_offers_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_offers_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_offers_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_offers_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: true
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      room_overtime_owner_releases: {
        Row: {
          action: string
          actor_id: string
          checkout_deadline: string
          id: string
          reason: string
          released_at: string
          room_id: string
          transaction_id: string
        }
        ComputedFields: never
        Insert: {
          action?: string
          actor_id: string
          checkout_deadline: string
          id?: string
          reason: string
          released_at?: string
          room_id: string
          transaction_id: string
        }
        Update: {
          action?: string
          actor_id?: string
          checkout_deadline?: string
          id?: string
          reason?: string
          released_at?: string
          room_id?: string
          transaction_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_overtime_owner_releases_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_overtime_owner_releases_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      room_transfer_events: {
        Row: {
          administration_fee: number
          cash_session_id: string | null
          charge_amount: number
          charge_event_id: string | null
          created_at: string
          id: string
          invoice_after: number
          invoice_before: number
          payment_ids: NonNullable<Json>
          payment_request: NonNullable<Json>
          price_difference: number
          processed_by: string
          reason: string
          request_idempotency_key: string
          source_group: string
          source_rate: number
          source_room_id: string
          target_group: string
          target_rate: number
          target_room_id: string
          transaction_id: string
          transaction_number: string
          transfer_status: string
        }
        ComputedFields: never
        Insert: {
          administration_fee: number
          cash_session_id?: string | null
          charge_amount: number
          charge_event_id?: string | null
          created_at?: string
          id?: string
          invoice_after: number
          invoice_before: number
          payment_ids?: NonNullable<Json>
          payment_request?: NonNullable<Json>
          price_difference: number
          processed_by: string
          reason: string
          request_idempotency_key: string
          source_group: string
          source_rate: number
          source_room_id: string
          target_group: string
          target_rate: number
          target_room_id: string
          transaction_id: string
          transaction_number: string
          transfer_status: string
        }
        Update: {
          administration_fee?: number
          cash_session_id?: string | null
          charge_amount?: number
          charge_event_id?: string | null
          created_at?: string
          id?: string
          invoice_after?: number
          invoice_before?: number
          payment_ids?: NonNullable<Json>
          payment_request?: NonNullable<Json>
          price_difference?: number
          processed_by?: string
          reason?: string
          request_idempotency_key?: string
          source_group?: string
          source_rate?: number
          source_room_id?: string
          target_group?: string
          target_rate?: number
          target_room_id?: string
          transaction_id?: string
          transaction_number?: string
          transfer_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_transfer_events_cash_session_id_fkey"
            columns: ["cash_session_id"]
            isOneToOne: false
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_transfer_events_charge_event_id_fkey"
            columns: ["charge_event_id"]
            isOneToOne: false
            referencedRelation: "finance_charge_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_transfer_events_source_room_id_fkey"
            columns: ["source_room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_transfer_events_target_room_id_fkey"
            columns: ["target_room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "room_transfer_events_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      room_types: {
        Row: {
          active: boolean
          created_at: string
          description: string
          id: string
          name: string
          pricing_group: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string
          id?: string
          name: string
          pricing_group?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string
          id?: string
          name?: string
          pricing_group?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      rooms: {
        Row: {
          active: boolean
          base_price: number
          created_at: string
          id: string
          lantai: number | null
          notes: string
          room_number: string
          room_type_id: string
          status: Database["public"]["Enums"]["room_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          base_price?: number
          created_at?: string
          id?: string
          lantai?: number | null
          notes?: string
          room_number: string
          room_type_id: string
          status?: Database["public"]["Enums"]["room_status"]
          updated_at?: string
        }
        Update: {
          active?: boolean
          base_price?: number
          created_at?: string
          id?: string
          lantai?: number | null
          notes?: string
          room_number?: string
          room_type_id?: string
          status?: Database["public"]["Enums"]["room_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rooms_room_type_id_fkey"
            columns: ["room_type_id"]
            isOneToOne: false
            referencedRelation: "room_types"
            referencedColumns: ["id"]
          },
        ]
      }
      stay_checkout_release_guard: {
        Row: {
          activated_at: string | null
          enabled: boolean
          only_row: boolean
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          enabled?: boolean
          only_row?: boolean
        }
        Update: {
          activated_at?: string | null
          enabled?: boolean
          only_row?: boolean
        }
        Relationships: []
      }
      stay_time_actions: {
        Row: {
          cash_session_id: string | null
          charge_amount: number
          charge_event_id: string
          created_at: string
          deadline_after: string
          deadline_before: string
          hours_billed: number
          id: string
          kind: string
          package_id: string | null
          payment_ids: NonNullable<Json>
          payment_request: NonNullable<Json>
          processed_by: string
          request_idempotency_key: string
          transaction_id: string
          transaction_number: string
        }
        ComputedFields: never
        Insert: {
          cash_session_id?: string | null
          charge_amount: number
          charge_event_id: string
          created_at?: string
          deadline_after: string
          deadline_before: string
          hours_billed?: number
          id?: string
          kind: string
          package_id?: string | null
          payment_ids?: NonNullable<Json>
          payment_request?: NonNullable<Json>
          processed_by: string
          request_idempotency_key: string
          transaction_id: string
          transaction_number: string
        }
        Update: {
          cash_session_id?: string | null
          charge_amount?: number
          charge_event_id?: string
          created_at?: string
          deadline_after?: string
          deadline_before?: string
          hours_billed?: number
          id?: string
          kind?: string
          package_id?: string | null
          payment_ids?: NonNullable<Json>
          payment_request?: NonNullable<Json>
          processed_by?: string
          request_idempotency_key?: string
          transaction_id?: string
          transaction_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "stay_time_actions_cash_session_id_fkey"
            columns: ["cash_session_id"]
            isOneToOne: false
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stay_time_actions_charge_event_id_fkey"
            columns: ["charge_event_id"]
            isOneToOne: false
            referencedRelation: "finance_charge_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stay_time_actions_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stay_time_actions_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      transaction_extra_guest_events: {
        Row: {
          added_count: number
          cash_session_id: string | null
          charge_amount: number
          charge_event_id: string | null
          created_at: string
          current_guest_count: number
          current_paid_extra_count: number
          expected_amount: number
          id: string
          idempotency_key: string
          payment_ids: NonNullable<Json>
          payment_request: NonNullable<Json>
          previous_guest_count: number
          previous_paid_extra_count: number
          processed_by: string
          transaction_id: string
          transaction_number: string
        }
        ComputedFields: never
        Insert: {
          added_count: number
          cash_session_id?: string | null
          charge_amount: number
          charge_event_id?: string | null
          created_at?: string
          current_guest_count: number
          current_paid_extra_count: number
          expected_amount: number
          id?: string
          idempotency_key: string
          payment_ids?: NonNullable<Json>
          payment_request?: NonNullable<Json>
          previous_guest_count: number
          previous_paid_extra_count: number
          processed_by: string
          transaction_id: string
          transaction_number: string
        }
        Update: {
          added_count?: number
          cash_session_id?: string | null
          charge_amount?: number
          charge_event_id?: string | null
          created_at?: string
          current_guest_count?: number
          current_paid_extra_count?: number
          expected_amount?: number
          id?: string
          idempotency_key?: string
          payment_ids?: NonNullable<Json>
          payment_request?: NonNullable<Json>
          previous_guest_count?: number
          previous_paid_extra_count?: number
          processed_by?: string
          transaction_id?: string
          transaction_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "transaction_extra_guest_events_cash_session_id_fkey"
            columns: ["cash_session_id"]
            isOneToOne: false
            referencedRelation: "finance_cash_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_extra_guest_events_charge_event_id_fkey"
            columns: ["charge_event_id"]
            isOneToOne: false
            referencedRelation: "finance_charge_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transaction_extra_guest_events_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          base_price_snapshot: number | null
          checked_out_at: string | null
          commission_mode_snapshot: string | null
          commission_per_room_amount_snapshot: number | null
          commission_rate_snapshot: number | null
          commission_rounding_snapshot: string | null
          created_at: string
          created_by: string
          day_mode: string | null
          demo_archived_at: string | null
          demo_archived_by: string | null
          ends_at: string | null
          extra_guest_charge: number
          extra_guest_count: number
          extra_guest_unit_price: number
          guest_count: number
          guest_id: string
          id: string
          minimum_dp_amount_snapshot: number | null
          minimum_dp_mode_snapshot: string | null
          minimum_dp_value_snapshot: number | null
          package_id: string | null
          price_snapshot: number | null
          room_id: string
          scheduled_check_in: string | null
          scheduled_check_out: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["transaction_status"]
          transaction_number: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          base_price_snapshot?: number | null
          checked_out_at?: string | null
          commission_mode_snapshot?: string | null
          commission_per_room_amount_snapshot?: number | null
          commission_rate_snapshot?: number | null
          commission_rounding_snapshot?: string | null
          created_at?: string
          created_by?: string
          day_mode?: string | null
          demo_archived_at?: string | null
          demo_archived_by?: string | null
          ends_at?: string | null
          extra_guest_charge?: number
          extra_guest_count?: number
          extra_guest_unit_price?: number
          guest_count?: number
          guest_id: string
          id?: string
          minimum_dp_amount_snapshot?: number | null
          minimum_dp_mode_snapshot?: string | null
          minimum_dp_value_snapshot?: number | null
          package_id?: string | null
          price_snapshot?: number | null
          room_id: string
          scheduled_check_in?: string | null
          scheduled_check_out?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["transaction_status"]
          transaction_number: string
          updated_at?: string
        }
        Update: {
          base_price_snapshot?: number | null
          checked_out_at?: string | null
          commission_mode_snapshot?: string | null
          commission_per_room_amount_snapshot?: number | null
          commission_rate_snapshot?: number | null
          commission_rounding_snapshot?: string | null
          created_at?: string
          created_by?: string
          day_mode?: string | null
          demo_archived_at?: string | null
          demo_archived_by?: string | null
          ends_at?: string | null
          extra_guest_charge?: number
          extra_guest_count?: number
          extra_guest_unit_price?: number
          guest_count?: number
          guest_id?: string
          id?: string
          minimum_dp_amount_snapshot?: number | null
          minimum_dp_mode_snapshot?: string | null
          minimum_dp_value_snapshot?: number | null
          package_id?: string | null
          price_snapshot?: number | null
          room_id?: string
          scheduled_check_in?: string | null
          scheduled_check_out?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["transaction_status"]
          transaction_number?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_package_id_fkey"
            columns: ["package_id"]
            isOneToOne: false
            referencedRelation: "packages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_template_audit: {
        Row: {
          action: string
          actor_id: string
          id: number
          kind: string
          recorded_at: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          id?: never
          kind: string
          recorded_at?: string
          version_id: string
        }
        Update: {
          action?: string
          actor_id?: string
          id?: never
          kind?: string
          recorded_at?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_template_audit_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_template_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_template_versions: {
        Row: {
          body: string
          created_at: string
          created_by: string
          id: string
          kind: string
          revision: number
          status: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by: string
          id?: string
          kind: string
          revision: number
          status?: string
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          revision?: number
          status?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      activate_receipt_template_version: {
        Args: { _template_id: string }
        Returns: undefined
      }
      add_extra_guests: {
        Args: {
          _add_count: number
          _expected_amount: number
          _expected_guest_count: number
          _idempotency_key: string
          _payments: Json
          _session_id: string
          _transaction_id: string
        }
        Returns: Json
      }
      advance_room_cleaning:
        | { Args: { _room_id: string }; Returns: undefined }
        | { Args: { _note: string; _room_id: string }; Returns: undefined }
      allocate_b25_employee_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      apply_finance_closing_correction_20261230: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      apply_finance_percentage_schedule_20261231: {
        Args: {
          _expected_commission: number
          _expected_count: number
          _expected_gross: number
        }
        Returns: Json
      }
      apply_official_package_timing: {
        Args: { _package_id: string; _package_name: string }
        Returns: undefined
      }
      b25_account_not_disabled: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      b25_add_guest_categorized_note: {
        Args: { p_body: string; p_guest_id: string; p_note_type?: string }
        Returns: string
      }
      b25_read_homestay_profile: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string
          business_name: string
          phone: string
          updated_at: string
          whatsapp: string
        }[]
      }
      b25_save_homestay_profile: {
        Args: {
          _address: string
          _business_name: string
          _phone: string
          _whatsapp: string
        }
        Returns: undefined
      }
      calculate_package_stay_times: {
        Args: { _package_id: string; _started_at?: string }
        Returns: {
          ends_at: string
          started_at: string
        }[]
      }
      calculate_scheduled_booking_times: {
        Args: { _package_id: string; _scheduled_check_in: string }
        Returns: {
          scheduled_check_in: string
          scheduled_check_out: string
        }[]
      }
      can_frontdesk: { Args: { _user_id: string }; Returns: boolean }
      can_housekeeping: { Args: { _user_id: string }; Returns: boolean }
      can_operate: { Args: { _user_id: string }; Returns: boolean }
      can_view_finance: { Args: { _user_id: string }; Returns: boolean }
      can_view_operations: { Args: { _user_id: string }; Returns: boolean }
      cancel_booking_owner: {
        Args: {
          _ack_future?: boolean
          _confirmation: string
          _reason: string
          _transaction_id: string
        }
        Returns: string
      }
      change_package_prices: {
        Args: {
          _package_id: string
          _reason: string
          _weekday_price: number
          _weekend_price: number
        }
        Returns: undefined
      }
      check_booking_quote_schedule: {
        Args: {
          _package_id: string
          _room_id: string
          _scheduled_check_in: string
        }
        Returns: {
          has_conflict: boolean
          scheduled_check_in: string
          scheduled_check_out: string
        }[]
      }
      check_in_booking: { Args: { _transaction_id: string }; Returns: string }
      check_in_training_booking: {
        Args: { _session_id: string; _transaction_id: string }
        Returns: string
      }
      check_out_training_transaction: {
        Args: { _session_id: string; _transaction_id: string }
        Returns: string
      }
      check_out_transaction: {
        Args: { _transaction_id: string }
        Returns: string
      }
      close_finance_cash_session: {
        Args: { _allocation: Json; _reason?: string; _session_id: string }
        Returns: Json
      }
      close_finance_cash_session_allocated: {
        Args: {
          _dibawa_amount: number
          _expected_fingerprint: string
          _idempotency_key: string
          _session_id: string
          _setor_amount: number
          _setor_method: string
        }
        Returns: Json
      }
      close_finance_cash_session_auto: {
        Args: { _expected_fingerprint: string; _session_id: string }
        Returns: Json
      }
      commit_limited_walkin: {
        Args: {
          _address: string
          _consent: boolean
          _day_mode: string
          _guest_count: number
          _mode: string
          _name: string
          _package_id: string
          _payments: Json
          _phone: string
          _quote_id: string
          _request_fingerprint: string
          _request_idempotency_key: string
          _room_id: string
          _scheduled_check_in: string
          _session_id: string
        }
        Returns: Json
      }
      complete_housekeeping_checklist: {
        Args: {
          _ashtray_ok: boolean
          _checklist_id: string
          _exhaust_fan_ok: boolean
          _fan_ok: boolean
          _issue_note?: string
          _mineral_water_ok: boolean
          _room_id: string
          _tissue_ok: boolean
          _towel_ok: boolean
          _tv_remote_ok: boolean
        }
        Returns: string
      }
      complete_housekeeping_checklist_with_linen: {
        Args: {
          _ashtray_ok: boolean
          _checklist_id: string
          _exhaust_fan_ok: boolean
          _fan_ok: boolean
          _issue_note?: string
          _linen_choice: string
          _mineral_water_ok: boolean
          _room_id: string
          _tissue_ok: boolean
          _towel_ok: boolean
          _tv_remote_ok: boolean
        }
        Returns: string
      }
      confirm_finance_drawer_handover: {
        Args: { _actual_amount: number; _handoff_id: string; _reason?: string }
        Returns: undefined
      }
      confirm_pos58_owner_evidence: {
        Args: {
          _confirmation_id: string
          _owner_id: string
          _print_request_id: string
          _spool_event_id: string
        }
        Returns: undefined
      }
      create_direct_paid_reservation: {
        Args: {
          _address: string
          _day: string
          _end: string
          _guest_count: number
          _guest_request?: string
          _id: string
          _name: string
          _package: string
          _payments: Json
          _phone: string
          _room: string
          _session: string
          _start: string
          _total: number
        }
        Returns: Json
      }
      create_finance_auto_deposit: {
        Args: { _idempotency_key: string; _session_id: string }
        Returns: string
      }
      create_finance_deposit: {
        Args: {
          _amount: number
          _bank_account_id?: string
          _idempotency_key: string
          _method: string
          _proof_ref?: string
          _session_id: string
        }
        Returns: string
      }
      create_finance_refund: {
        Args: {
          _amount: number
          _idempotency_key: string
          _reason: string
          _refund_method: string
          _source_session_id: string
          _source_type: string
          _transaction_id: string
        }
        Returns: string
      }
      create_finance_training_assignment: {
        Args: {
          _starts_on: string
          _supervisor_user_id: string
          _trainee_user_id: string
        }
        Returns: string
      }
      create_official_package: {
        Args: {
          _active: boolean
          _description: string
          _name: string
          _weekday_price: number
          _weekend_price: number
        }
        Returns: string
      }
      create_reservation:
        | {
            Args: {
              _address: string
              _amount: number
              _day_mode: string
              _method: string
              _mode: string
              _name: string
              _package_id: string
              _phone: string
              _room_id: string
              _scheduled_check_in: string
            }
            Returns: string
          }
        | {
            Args: {
              _address: string
              _amount: number
              _day_mode: string
              _idempotency_key: string
              _method: string
              _mode: string
              _name: string
              _package_id: string
              _phone: string
              _room_id: string
              _scheduled_check_in: string
              _session_id: string
            }
            Returns: string
          }
        | {
            Args: {
              _address: string
              _amount: number
              _day_mode: string
              _guest_count: number
              _idempotency_key: string
              _method: string
              _mode: string
              _name: string
              _package_id: string
              _phone: string
              _room_id: string
              _scheduled_check_in: string
              _session_id: string
            }
            Returns: string
          }
      create_reservation_combined: {
        Args: {
          _address: string
          _day_mode: string
          _guest_count?: number
          _mode: string
          _name: string
          _package_id: string
          _payments: Json
          _phone: string
          _request_fingerprint?: string
          _request_idempotency_key?: string
          _room_id: string
          _scheduled_check_in?: string
          _session_id?: string
        }
        Returns: Json
      }
      create_reservation_offer: {
        Args: {
          _address: string
          _id: string
          _name: string
          _package: string
          _phone: string
          _room: string
          _start: string
        }
        Returns: Json
      }
      create_reservation_offer_with_request: {
        Args: {
          _address: string
          _guest_request?: string
          _id: string
          _name: string
          _package: string
          _phone: string
          _room: string
          _start: string
        }
        Returns: Json
      }
      create_training_finance_deposit: {
        Args: {
          _amount: number
          _bank_account_id?: string
          _idempotency_key: string
          _method: string
          _proof_ref?: string
          _session_id: string
        }
        Returns: string
      }
      create_training_reservation:
        | {
            Args: {
              _address: string
              _amount: number
              _day_mode: string
              _idempotency_key?: string
              _method: string
              _mode: string
              _name: string
              _package_id: string
              _phone: string
              _room_id: string
              _scheduled_check_in?: string
              _session_id?: string
            }
            Returns: string
          }
        | {
            Args: {
              _address: string
              _amount: number
              _day_mode: string
              _guest_count: number
              _idempotency_key: string
              _method: string
              _mode: string
              _name: string
              _package_id: string
              _phone: string
              _room_id: string
              _scheduled_check_in: string
              _session_id: string
            }
            Returns: string
          }
      create_training_reservation_combined: {
        Args: {
          _address: string
          _day_mode: string
          _guest_count?: number
          _mode: string
          _name: string
          _package_id: string
          _payments: Json
          _phone: string
          _request_fingerprint?: string
          _request_idempotency_key?: string
          _room_id: string
          _scheduled_check_in?: string
          _session_id?: string
        }
        Returns: Json
      }
      decide_finance_deposit: {
        Args: { _deposit_id: string; _reason?: string; _status: string }
        Returns: undefined
      }
      direct_paid_reservation_ready: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      finance_auto_closing_contract_version: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      finance_auto_closing_preview: {
        Args: { _session_id: string }
        Returns: Json
      }
      finance_closing_count_contract_version: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      finance_commission_at: {
        Args: { _at: string }
        Returns: {
          mode: string
          per_room_amount: number
          rate: number
          rounding_rule: string
        }[]
      }
      finance_is_booking_operator: {
        Args: { _user_id: string }
        Returns: boolean
      }
      finance_is_owner_or_supervisor: {
        Args: { _user_id: string }
        Returns: boolean
      }
      finance_receipt_config_time: {
        Args: { _at: string; _day: string }
        Returns: string
      }
      finance_training_assignment_for: {
        Args: { _user_id: string }
        Returns: {
          ends_on: string
          id: string
          label: string
          starts_on: string
          status: string
          supervisor_user_id: string
          trainee_user_id: string
        }[]
      }
      finance_training_context_assignment: {
        Args: { _session_id: string; _user_id: string }
        Returns: string
      }
      finance_training_context_matches_session: {
        Args: { _session_id: string; _user_id: string }
        Returns: boolean
      }
      finance_training_context_valid: {
        Args: { _user_id: string }
        Returns: boolean
      }
      finance_training_current_user_can_read_session: {
        Args: { _session_id: string }
        Returns: boolean
      }
      finance_training_current_user_is_restricted: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      finance_training_is_restricted: {
        Args: { _user_id: string }
        Returns: boolean
      }
      finance_training_session_is_valid: {
        Args: { _session_id: string; _user_id: string }
        Returns: boolean
      }
      fnb_bank_active: {
        Args: { _active: boolean; _id: string }
        Returns: string
      }
      fnb_bank_add: {
        Args: { _label: string; _number: string }
        Returns: string
      }
      fnb_catalog_list: { Args: Record<PropertyKey, never>; Returns: Json }
      fnb_expense_add: {
        Args: {
          _amount: number
          _bank: string
          _description: string
          _method: string
          _request: string
        }
        Returns: string
      }
      fnb_expense_reverse: {
        Args: { _id: string; _reason: string }
        Returns: string
      }
      fnb_finance_day: { Args: { _date: string }; Returns: Json }
      fnb_general_catalog: { Args: Record<PropertyKey, never>; Returns: Json }
      fnb_general_create: {
        Args: {
          _code: string
          _guest_name: string
          _items: Json
          _method: string
          _note: string
          _request_id: string
          _total: number
        }
        Returns: string
      }
      fnb_general_feedback: {
        Args: { _code: string; _feedback: string; _order: string }
        Returns: boolean
      }
      fnb_general_open: { Args: { _token: string }; Returns: boolean }
      fnb_general_orders: { Args: { _code: string }; Returns: Json }
      fnb_guest_catalog: { Args: { _room: string }; Returns: Json }
      fnb_guest_create: {
        Args: {
          _code: string
          _items: Json
          _method: string
          _note: string
          _request_id: string
          _room: string
          _total: number
        }
        Returns: string
      }
      fnb_guest_feedback: {
        Args: {
          _code: string
          _feedback: string
          _order: string
          _room: string
        }
        Returns: boolean
      }
      fnb_guest_issue_access: {
        Args: { _revoke: boolean; _transaction: string }
        Returns: Json
      }
      fnb_guest_open_room: {
        Args: { _room: string; _token: string }
        Returns: boolean
      }
      fnb_guest_orders: {
        Args: { _code: string; _room: string }
        Returns: Json
      }
      fnb_guest_save_settings: {
        Args: { _eta: number; _open: boolean; _qris_path: string }
        Returns: boolean
      }
      fnb_guest_staff_context: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      fnb_order_advance: {
        Args: {
          _amount: number
          _id: string
          _method: string
          _next: string
          _revision: string
        }
        Returns: string
      }
      fnb_order_context: { Args: Record<PropertyKey, never>; Returns: Json }
      fnb_order_create: {
        Args: {
          _items: Json
          _note: string
          _request_id: string
          _room_id: string
          _total: number
          _transaction_id: string
        }
        Returns: string
      }
      fnb_prepare_receipt: {
        Args: {
          _kind: string
          _order: string
          _request: string
          _terminal: string
        }
        Returns: Json
      }
      fnb_prepare_service_ticket: {
        Args: {
          _copy: boolean
          _kind: string
          _order: string
          _request: string
          _terminal: string
        }
        Returns: Json
      }
      fnb_receipt_data: { Args: { _order: string }; Returns: Json }
      fnb_save_category: {
        Args: { _id: string; _name: string; _revision: string }
        Returns: string
      }
      fnb_save_item: {
        Args: {
          _category_id: string
          _description: string
          _id: string
          _name: string
          _photo_path: string
          _price: number
          _revision: string
          _status: string
        }
        Returns: string
      }
      fnb_service_ticket_data: {
        Args: { _kind: string; _order: string }
        Returns: Json
      }
      fnb_service_tickets: { Args: { _order: string }; Returns: Json }
      fnb_set_availability: {
        Args: { _id: string; _revision: string; _status: string }
        Returns: string
      }
      get_booking_quote_minimum_dp: {
        Args: Record<PropertyKey, never>
        Returns: {
          minimum_dp_mode: string
          minimum_dp_value: number
        }[]
      }
      get_finance_session_summary: {
        Args: { _session_id: string }
        Returns: Json
      }
      get_finance_training_context: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_operational_day_mode: {
        Args: { _calendar_date: string }
        Returns: string
      }
      get_training_finance_session_summary: {
        Args: { _session_id: string }
        Returns: Json
      }
      guard_checkout_grace_resolution: {
        Args: { _transaction_id: string }
        Returns: undefined
      }
      has_employee_position: {
        Args: {
          _positions: Database["public"]["Enums"]["employee_position"][]
          _user_id: string
        }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hk_linen_inspection_status: {
        Args: { _inspection_id: string }
        Returns: Json
      }
      hk_linen_status: { Args: { _room_id: string }; Returns: Json }
      hk_maintenance_transaction_events: {
        Args: Record<PropertyKey, never>
        Returns: {
          checked_out_at: string
          room_id: string
          started_at: string
          status: string
        }[]
      }
      is_receptionist: { Args: { _user_id: string }; Returns: boolean }
      issue_payment_receipt: { Args: { _payment_id: string }; Returns: string }
      limited_walkin_ready: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      list_pos58_pending_owner_confirmation: {
        Args: { _limit?: number; _owner_id: string }
        Returns: Json
      }
      manage_finance_expense: {
        Args: {
          _action: string
          _changes: Json
          _expected: Json
          _expense_id: string
          _reason: string
          _request_key: string
        }
        Returns: Json
      }
      manage_stay_actions: {
        Args: {
          _add_count: number
          _confirmation: string
          _package_id: string
          _payments: Json
          _quote: Json
          _reason: string
          _request_id: string
          _session_id: string
          _target_room_id: string
          _transaction_id: string
        }
        Returns: Json
      }
      next_expense_number: { Args: Record<PropertyKey, never>; Returns: string }
      next_housekeeping_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      next_transaction_number: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      open_finance_cash_session: {
        Args: { _opening_cash?: number }
        Returns: string
      }
      override_room_ready:
        | { Args: { _room_id: string }; Returns: undefined }
        | { Args: { _note: string; _room_id: string }; Returns: undefined }
      owner_archive_demo: {
        Args: { _confirmation: string; _id: string }
        Returns: string
      }
      owner_checkout_pin_set: {
        Args: { _current_pin: string; _new_pin: string }
        Returns: Json
      }
      owner_checkout_pin_status: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      owner_checkout_without_overtime: {
        Args: { _pin: string; _reason: string; _transaction_id: string }
        Returns: Json
      }
      owner_delete_demo: {
        Args: {
          _confirmation: string
          _demo_confirmed: boolean
          _id: string
          _kind: string
        }
        Returns: string
      }
      owner_save_whatsapp_reminder_template: {
        Args: { _body: string; _kind: string }
        Returns: string
      }
      owner_save_whatsapp_template: {
        Args: { _body: string; _kind: string }
        Returns: string
      }
      prepare_receipt_gdi: {
        Args: {
          _idempotency_key: string
          _payment_id: string
          _terminal_id: string
        }
        Returns: Json
      }
      quote_limited_walkin: {
        Args: {
          _guest_count: number
          _package_id: string
          _room_id: string
          _session_id: string
        }
        Returns: Json
      }
      quote_stay_actions: {
        Args: {
          _add_count: number
          _package_id: string
          _target_room_id: string
          _transaction_id: string
        }
        Returns: Json
      }
      quote_stay_time_action: {
        Args: { _action: string; _package_id: string; _transaction_id: string }
        Returns: Json
      }
      read_active_whatsapp_reminder_template: {
        Args: { _kind: string }
        Returns: {
          body: string
          kind: string
          revision: number
        }[]
      }
      read_active_whatsapp_template: {
        Args: { _kind: string }
        Returns: {
          body: string
          kind: string
          revision: number
        }[]
      }
      read_dashboard_stay_activity_today: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      read_dashboard_turnover: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      read_employee_account_status_event: {
        Args: { _employee_id: string }
        Returns: Json
      }
      read_finance_expense_changes: {
        Args: { _expense_id?: string }
        Returns: Json
      }
      read_finance_retro_commission: {
        Args: { _session_id: string }
        Returns: Json
      }
      read_finance_session_continuation: {
        Args: { _session_id: string }
        Returns: Json
      }
      read_owner_booking_completion_audit: {
        Args: { _transaction_id: string }
        Returns: Json
      }
      read_payment_confirmation_refunds: {
        Args: { _transaction_id: string }
        Returns: Json
      }
      read_reservation_guest_request: {
        Args: { _reservation_id?: string; _transaction_id?: string }
        Returns: Json
      }
      read_reservation_offers: {
        Args: { _guest?: string; _id?: string; _page?: number }
        Returns: Json
      }
      read_stay_action_receipt_batches: {
        Args: { _transaction_id: string }
        Returns: Json
      }
      read_visible_finance_deposit_totals: {
        Args: Record<PropertyKey, never>
        Returns: {
          accepted_cash: number
          pending_count: number
          session_id: string
        }[]
      }
      read_visible_finance_deposit_totals_v2: {
        Args: Record<PropertyKey, never>
        Returns: {
          accepted_cash: number
          accepted_total: number
          accepted_transfer: number
          pending_count: number
          session_id: string
        }[]
      }
      reassign_booking_room: {
        Args: {
          _confirmation: string
          _reason: string
          _target_room_id: string
          _transaction_id: string
        }
        Returns: string
      }
      reconcile_finished_booking_owner: {
        Args: {
          _actual_check_in: string
          _actual_check_out: string
          _confirmation: string
          _evidence: string
          _reason: string
          _request_key: string
          _transaction_id: string
        }
        Returns: Json
      }
      reconcile_limited_walkin: {
        Args: { _quote_id: string; _request_key: string }
        Returns: Json
      }
      record_employee_account_status_email: {
        Args: { _event: string; _status: string }
        Returns: undefined
      }
      record_finance_expense: {
        Args: {
          _amount: number
          _category: string
          _idempotency_key: string
          _method: string
          _note?: string
          _session_id: string
        }
        Returns: string
      }
      record_hk_operational_action: {
        Args: { _action: string; _payload: Json; _request_id: string }
        Returns: string
      }
      record_housekeeping_maintenance: {
        Args: {
          _location_code: string
          _maintenance_id: string
          _note?: string
          _performed_by?: string
          _room_id: string
          _work_type: string
        }
        Returns: string
      }
      record_housekeeping_transaction_resolution: {
        Args: {
          _checkout_activity_log_id: string
          _evidence_ref: string
          _reason: string
          _room_id: string
          _transaction_id: string
        }
        Returns: string
      }
      record_receipt_gdi_evidence: {
        Args: {
          _confirmed_by: string
          _event_id: string
          _evidence_ref: string
          _job_id: number
          _print_request_id: string
          _status: string
          _terminal_id: string
        }
        Returns: undefined
      }
      record_receipt_print_result: {
        Args: {
          _error_code?: string
          _error_message?: string
          _physical_confirmed?: boolean
          _print_request_id: string
          _status: string
        }
        Returns: undefined
      }
      record_training_finance_expense: {
        Args: {
          _amount: number
          _category: string
          _idempotency_key: string
          _method: string
          _note?: string
          _session_id: string
        }
        Returns: string
      }
      record_training_transaction_payment: {
        Args: {
          _amount: number
          _idempotency_key: string
          _method: string
          _session_id: string
          _transaction_id: string
        }
        Returns: string
      }
      record_training_transaction_payment_combined: {
        Args: {
          _payments: Json
          _request_fingerprint: string
          _request_idempotency_key: string
          _session_id: string
          _transaction_id: string
        }
        Returns: Json
      }
      record_transaction_payment:
        | {
            Args: { _amount: number; _method: string; _transaction_id: string }
            Returns: string
          }
        | {
            Args: {
              _amount: number
              _idempotency_key: string
              _method: string
              _transaction_id: string
            }
            Returns: string
          }
        | {
            Args: {
              _amount: number
              _idempotency_key: string
              _method: string
              _session_id: string
              _transaction_id: string
            }
            Returns: string
          }
      record_transaction_payment_combined: {
        Args: {
          _payments: Json
          _request_fingerprint: string
          _request_idempotency_key: string
          _session_id: string
          _transaction_id: string
        }
        Returns: Json
      }
      release_room_overtime_block: {
        Args: { _reason: string; _transaction_id: string }
        Returns: string
      }
      rename_finance_expense_option: {
        Args: { _id: string; _kind: string; _new_name: string }
        Returns: string
      }
      request_finance_carried_deposit: {
        Args: { _idempotency_key: string; _method: string; _session_id: string }
        Returns: string
      }
      request_receipt_print: {
        Args: { _idempotency_key: string; _receipt_id: string }
        Returns: Json
      }
      reschedule_booking_owner: {
        Args: {
          _confirmation: string
          _new_scheduled_check_in: string
          _reason: string
          _transaction_id: string
        }
        Returns: string
      }
      resolve_finance_training_assignment: {
        Args: {
          _assignment_id: string
          _resolution_note?: string
          _status: string
        }
        Returns: undefined
      }
      resolve_housekeeping_source_transfer: {
        Args: { _room_id: string }
        Returns: string
      }
      resolve_housekeeping_transaction: {
        Args: { _room_id: string }
        Returns: string
      }
      resolve_stay_time_action: {
        Args: {
          _action: string
          _expected_charge: number
          _package_id: string
          _payments: Json
          _request_idempotency_key: string
          _session_id: string
          _transaction_id: string
        }
        Returns: Json
      }
      revise_booking: {
        Args: {
          _confirmation?: string
          _expected?: Json
          _package_id: string
          _reason?: string
          _room_id: string
          _scheduled_check_in: string
          _transaction_id: string
        }
        Returns: Json
      }
      revise_booking_owner: {
        Args: {
          _confirmation?: string
          _expected?: Json
          _package_id: string
          _pin?: string
          _reason?: string
          _room_id: string
          _scheduled_check_in: string
          _transaction_id: string
        }
        Returns: Json
      }
      save_dashboard_turnover: {
        Args: { _bonus: number; _standard: number }
        Returns: Json
      }
      save_receipt_template_version: {
        Args: {
          _blocks: Json
          _footer_config: Json
          _header_config: Json
          _preset: string
          _template_kind: string
        }
        Returns: string
      }
      search_reservation_guests: {
        Args: { _field: string; _term: string }
        Returns: {
          address: string
          full_name: string
          id: string
          phone: string
        }[]
      }
      set_employee_account_status: {
        Args: { _active: boolean; _expected_active: boolean; _id: string }
        Returns: Json
      }
      set_finance_commission_config: {
        Args: { _mode: string; _per_room_amount: number; _rate: number }
        Returns: string
      }
      set_finance_settings: {
        Args: { _minimum_dp_mode: string; _minimum_dp_value: number }
        Returns: undefined
      }
      transfer_room_with_charge: {
        Args: {
          _confirmation: string
          _expected_charge: number
          _payments: Json
          _reason: string
          _request_idempotency_key: string
          _session_id: string
          _target_room_id: string
          _transaction_id: string
        }
        Returns: Json
      }
      transition_reservation_offer: {
        Args: {
          _action: string
          _amount?: number
          _id: string
          _method?: string
          _payment_verified?: boolean
          _session?: string
        }
        Returns: Json
      }
      update_package: {
        Args: {
          _active: boolean
          _description: string
          _duration_minutes: number
          _name: string
          _package_id: string
          _reason: string
          _weekday_price: number
          _weekend_price: number
        }
        Returns: undefined
      }
      update_package_room_type_price: {
        Args: {
          _package_id: string
          _pricing_group: string
          _reason: string
          _weekday_price: number
          _weekend_price: number
        }
        Returns: undefined
      }
      upsert_finance_bank_account: {
        Args: {
          _account_name: string
          _account_number: string
          _active: boolean
          _bank_name: string
          _id: string
          _logo_key: string
        }
        Returns: string
      }
    }
    Enums: {
      app_role: "owner" | "employee"
      employee_position:
        | "receptionist"
        | "housekeeping"
        | "supervisor"
        | "inspector"
        | "investor"
      room_status: "ready" | "occupied" | "dirty" | "cleaning"
      transaction_status: "booking" | "check_in" | "check_out" | "cancelled"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["owner", "employee"],
      employee_position: [
        "receptionist",
        "housekeeping",
        "supervisor",
        "inspector",
        "investor",
      ],
      room_status: ["ready", "occupied", "dirty", "cleaning"],
      transaction_status: ["booking", "check_in", "check_out", "cancelled"],
    },
  },
} as const
