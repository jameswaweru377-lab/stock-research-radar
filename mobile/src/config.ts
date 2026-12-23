/** Public identifiers. Every copy of the app contains them, and none of them opens an account by itself. */
export const config = {
  supabaseUrl: "https://dsswwnetoronbornucdd.supabase.co",
  supabaseKey: "sb_publishable_nuLqqITcu01jzgR4t9_fCA_Vk9mUdxU", // The "publishable" key, never the secret one.
  googleWebClientId: "224562548399-tsojpi87frmgirm04bst2h28aicfkhj3.apps.googleusercontent.com",
};
export const configured = /^sb_publishable_[A-Za-z0-9_-]{20,200}$/.test(config.supabaseKey);
