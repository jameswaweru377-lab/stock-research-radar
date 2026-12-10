import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {pollWhileVisible} from "./poll";

function page(state:DocumentVisibilityState="visible"){
 const target=new EventTarget();
 return Object.assign(target,{visibilityState:state});
}
describe("pollWhileVisible",()=>{
 beforeEach(()=>{vi.useFakeTimers();});
 afterEach(()=>{vi.useRealTimers();});
 it("refreshes on open and then every 10 seconds",()=>{
  const refresh=vi.fn(),stop=pollWhileVisible(refresh,page());
  expect(refresh).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(9999);expect(refresh).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(1);expect(refresh).toHaveBeenCalledTimes(2);
  vi.advanceTimersByTime(30000);expect(refresh).toHaveBeenCalledTimes(5);
  stop();
 });
 it("pauses while hidden and refreshes as soon as the page is shown again",()=>{
  const refresh=vi.fn(),doc=page("hidden"),stop=pollWhileVisible(refresh,doc);
  vi.advanceTimersByTime(60000);expect(refresh).not.toHaveBeenCalled();
  doc.visibilityState="visible";doc.dispatchEvent(new Event("visibilitychange"));
  expect(refresh).toHaveBeenCalledTimes(1);
  stop();
 });
 it("stops when the section is closed",()=>{
  const refresh=vi.fn(),doc=page(),stop=pollWhileVisible(refresh,doc);
  stop();vi.advanceTimersByTime(60000);doc.dispatchEvent(new Event("visibilitychange"));
  expect(refresh).toHaveBeenCalledTimes(1);
 });
});
