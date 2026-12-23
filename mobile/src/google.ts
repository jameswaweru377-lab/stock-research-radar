import {GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes} from "@react-native-google-signin/google-signin";
import {config} from "./config";
import {Offline} from "./session";

GoogleSignin.configure({webClientId: config.googleWebClientId});

/** Null when the owner closes Google's window. */
export async function googleIdToken(): Promise<string | null> {
  try {
    await GoogleSignin.hasPlayServices();
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return null;
    if (!response.data.idToken) throw new Error("Google did not confirm this account. Try again.");
    return response.data.idToken;
  } catch (error) {
    if (isErrorWithCode(error)) {
      if (error.code === statusCodes.IN_PROGRESS) return null;
      if (error.code === "7") throw new Offline(); // Google's code for no network.
      if (error.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) throw new Error("Update Google Play services, then try again.");
      throw new Error(`Google sign-in failed (${error.code}). Try again.`);
    }
    throw error;
  }
}
/** Forget the choice, so the next sign-in can pick another account. */
export const forgetGoogle = () => GoogleSignin.signOut().catch(() => null);
