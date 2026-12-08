export interface StravaTokenResponse {
  access_token: string
  refresh_token: string
  expires_at: number
  athlete: { id: number; firstname: string; lastname: string; profile?: string }
}

export interface StravaGear {
  id: string
  name: string
  primary: boolean
  distance: number
  brand_name: string | null
  model_name: string | null
  retired: boolean
  weight: number | null
  resource_state: number
}

export interface StravaAthlete {
  id: number
  firstname: string
  lastname: string
  city: string | null
  state: string | null
  country: string | null
  profile: string
  measurement_preference: 'feet' | 'meters'
  bikes: StravaGear[]
  shoes: StravaGear[]
}

export interface StravaActivity {
  id: number
  name: string
  sport_type: string
  start_date_local: string
  distance: number
  moving_time: number
  elapsed_time: number
  total_elevation_gain: number
  average_speed: number
  max_speed: number
  gear_id: string | null
  kudos_count: number
  calories: number
}
