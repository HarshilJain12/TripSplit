import { supabase } from '@/lib/supabase'

const TRIP_SUMMARY_COLUMNS = 'id, name, origin_label, destination_label, start_date, end_date, status'

/** Trips the signed-in user belongs to. Row-Level Security returns nothing else. */
export async function listMyTrips() {
  const { data, error } = await supabase
    .from('trips')
    .select(TRIP_SUMMARY_COLUMNS)
    .order('start_date', { ascending: false })
  if (error) throw error
  return data
}

/** One trip, or null when it does not exist OR the user is not a member (indistinguishable by design). */
export async function getTrip(id: string) {
  const { data, error } = await supabase
    .from('trips')
    .select(TRIP_SUMMARY_COLUMNS)
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data
}
