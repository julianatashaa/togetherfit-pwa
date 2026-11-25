// Hand-written subset of the generated Supabase schema types, covering
// only what the app currently queries. Extend as later phases touch more
// tables/views from database/migrations/.
export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          name: string
          avatar_url: string | null
          starting_weight_kg: number | null
          goal_weight_kg: number | null
          created_at: string
        }
        Insert: {
          id: string
          name: string
          avatar_url?: string | null
          starting_weight_kg?: number | null
          goal_weight_kg?: number | null
          created_at?: string
        }
        Update: Partial<{
          name: string
          avatar_url: string | null
          starting_weight_kg: number | null
          goal_weight_kg: number | null
        }>
        Relationships: []
      }
      couples: {
        Row: {
          id: string
          name: string | null
          // IANA zone, set once (016); round times are shown in it.
          timezone: string
          created_at: string
          // 024: stamped when a proposal is cancelled (Realtime signal only)
          rounds_changed_at: string | null
        }
        Insert: {
          id?: string
          name?: string | null
          created_at?: string
        }
        Update: Partial<{ name: string | null }>
        Relationships: []
      }
      couple_members: {
        Row: {
          id: string
          couple_id: string
          user_id: string
          joined_at: string
        }
        Insert: {
          id?: string
          couple_id: string
          user_id: string
          joined_at?: string
        }
        Update: Partial<{ couple_id: string; user_id: string }>
        Relationships: []
      }
      challenges: {
        Row: {
          id: string
          couple_id: string
          weekly_target_kg: number
          start_date: string
          status: string
          created_at: string
        }
        Insert: {
          id?: string
          couple_id: string
          weekly_target_kg?: number
          start_date: string
          status?: string
          created_at?: string
        }
        Update: Partial<{ weekly_target_kg: number; start_date: string; status: string }>
        Relationships: []
      }
      challenge_participants: {
        Row: {
          id: string
          challenge_id: string
          user_id: string
          joined_at: string
        }
        Insert: {
          id?: string
          challenge_id: string
          user_id: string
          joined_at?: string
        }
        Update: Partial<{ challenge_id: string; user_id: string }>
        Relationships: []
      }
      achievements: {
        Row: {
          code: string
          name: string
          description: string | null
          icon: string | null
          created_at: string
        }
        Insert: {
          code: string
          name: string
          description?: string | null
          icon?: string | null
          created_at?: string
        }
        Update: Partial<{ name: string; description: string | null; icon: string | null }>
        Relationships: []
      }
      weight_checkins: {
        Row: {
          id: string
          challenge_id: string
          user_id: string
          check_in_date: string
          weight_kg: number
          target_weight_loss_kg: number
          status: string
          created_at: string
        }
        Insert: {
          id?: string
          challenge_id: string
          user_id: string
          check_in_date: string
          weight_kg: number
          // Frozen server-side by trg_set_weight_checkin_result (008) --
          // whatever the client sends here is overwritten before the
          // NOT NULL check runs, so both are safely omittable.
          target_weight_loss_kg?: number
          status?: string
          created_at?: string
        }
        // No update policy exists (weight_checkins is an append-only audit
        // trail -- see 008_create_weight_checkins.sql), so there is
        // nothing updatable to type here.
        Update: Record<string, never>
        Relationships: []
      }
      couple_invites: {
        Row: {
          id: string
          code: string
          couple_id: string
          created_by: string
          used_by: string | null
          used_at: string | null
          expires_at: string
          created_at: string
        }
        // Only ever written by create_couple_invite() / join_couple_by_code()
        // (both security definer) -- there is no client insert/update policy.
        Insert: Record<string, never>
        Update: Record<string, never>
        Relationships: []
      }
      rounds: {
        Row: {
          id: string
          couple_id: string
          challenge_id: string
          period: 'weekly' | 'monthly'
          target_kg: number
          denda: string
          status: 'proposed' | 'active' | 'passed' | 'failed'
          proposed_by: string
          version: number
          starts_at: string | null
          ends_at: string | null
          checkin_opens_at: string | null
          evaluated_at: string | null
          created_at: string
          updated_at: string
          // 023: shared penalty edits used this round (0..3)
          penalty_edits_used: number
        }
        // Only ever written by the round RPCs in 015 (security definer) --
        // there is no client insert/update policy.
        Insert: Record<string, never>
        Update: Record<string, never>
        Relationships: []
      }
      round_partners: {
        Row: {
          round_id: string
          user_id: string
          agreed_at: string | null
          denda_done_at: string | null
          result: 'passed' | 'failed' | 'missed' | null
        }
        Insert: Record<string, never>
        Update: Record<string, never>
        Relationships: []
      }
      round_penalty_changes: {
        Row: {
          id: string
          round_id: string
          couple_id: string
          edit_number: number
          stage: 'proposal' | 'round'
          requested_by: string
          old_denda: string
          new_denda: string
          status: 'applied' | 'pending' | 'agreed' | 'declined' | 'expired' | 'withdrawn'
          responded_by: string | null
          created_at: string
          resolved_at: string | null
        }
        // Only written by update_round_proposal / request_penalty_change /
        // respond_penalty_change (023, security definer).
        Insert: Record<string, never>
        Update: Record<string, never>
        Relationships: []
      }
      round_weigh_ins: {
        Row: {
          id: string
          round_id: string
          user_id: string
          kind: 'start' | 'end'
          weight_kg: number
          source: 'entered' | 'reused' | 'fallback'
          weighed_at: string
          created_at: string
          updated_at: string
        }
        // Only written by record_start_weight / submit_end_checkin /
        // accept_round (016, security definer).
        Insert: Record<string, never>
        Update: Record<string, never>
        Relationships: []
      }
      user_achievements: {
        Row: {
          id: string
          user_id: string
          achievement_code: string
          unlocked_at: string
        }
        Insert: {
          id?: string
          user_id: string
          achievement_code: string
          unlocked_at?: string
        }
        Update: Partial<{ user_id: string; achievement_code: string }>
        Relationships: []
      }
    }
    Views: {
      weigh_in_timeline: {
        Row: {
          user_id: string
          weighed_at: string
          weight_kg: number
          kind: 'onboarding' | 'weekly' | 'round_start' | 'round_end'
          round_id: string | null
        }
        Relationships: []
      }
      weight_checkins_with_status: {
        Row: {
          id: string
          challenge_id: string
          user_id: string
          check_in_date: string
          weight_kg: number
          previous_weight_kg: number | null
          weight_difference_kg: number | null
          target_weight_loss_kg: number
          status: string
        }
        Relationships: []
      }
      couple_challenge_streaks: {
        Row: {
          challenge_id: string
          last_check_in_date: string | null
          successful_weeks: number
          failed_streak: number
          consequence_level: number
        }
        Relationships: []
      }
    }
    Functions: {
      create_couple_invite: {
        Args: Record<string, never>
        Returns: { code: string; expires_at: string }[]
      }
      join_couple_by_code: {
        Args: { p_code: string }
        Returns: { couple_id: string }[]
      }
      propose_round: {
        Args: { p_period: string; p_target_kg: number; p_denda: string }
        Returns: string
      }
      update_round_proposal: {
        Args: { p_round_id: string; p_period: string; p_target_kg: number; p_denda: string }
        Returns: undefined
      }
      accept_round: {
        Args: { p_round_id: string; p_version: number }
        Returns: undefined
      }
      cancel_round_proposal: {
        Args: { p_round_id: string }
        Returns: undefined
      }
      request_penalty_change: {
        Args: { p_round_id: string; p_denda: string; p_version: number }
        Returns: undefined
      }
      respond_penalty_change: {
        Args: { p_round_id: string; p_version: number; p_agree: boolean }
        Returns: undefined
      }
      withdraw_penalty_change: {
        Args: { p_round_id: string }
        Returns: undefined
      }
      my_latest_weigh_in: {
        Args: { p_before?: string }
        Returns: { weight_kg: number; weighed_at: string }[]
      }
      record_start_weight: {
        Args: { p_round_id: string; p_weight_kg: number }
        Returns: undefined
      }
      submit_end_checkin: {
        Args: { p_round_id: string; p_weight_kg: number }
        Returns: undefined
      }
      evaluate_my_rounds: {
        Args: Record<string, never>
        Returns: number
      }
      set_denda_done: {
        Args: { p_round_id: string; p_done: boolean }
        Returns: undefined
      }
    }
  }
}
