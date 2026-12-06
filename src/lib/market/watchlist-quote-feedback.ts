import type {DisplayQuote} from "./display-quote";
/** Flash only genuine forward changes in the completed SIP session feed.
 * No animation on the first observation, missing value or out-of-order response. */
export function watchPriceFlash(previous:Pick<DisplayQuote,"date"|"price">|undefined,next:Pick<DisplayQuote,"date"|"price">|undefined):"up"|"down"|null{
 if(!previous||!next||next.date<previous.date||!Number.isFinite(previous.price)||!Number.isFinite(next.price)||next.price===previous.price)return null;
 return next.price>previous.price?"up":"down";
}
