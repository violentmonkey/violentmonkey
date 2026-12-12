export default function getEventEmitter() {
  const events = {};
  return { on, off, fire };

  function on(type, func) {
    let list = events[type];
    if (!list) {
      list = [];
      events[type] = list;
    }
    list.push(func);
  }
  function off(type, func) {
    const list = events[type];
    if (list) {
      const i = list.indexOf(func);
      if (i >= 0) list.splice(i, 1);
    }
  }
  function fire(type, data) {
    const list = events[type];
    if (list) {
      list.forEach((func) => {
        func(data, type);
      });
    }
  }
}

/** @type {{ [cmd: string]: (arg: string, port: chrome.runtime.Port) => any }} */
export const onRuntimeConnect = {};

chrome.runtime.onConnect.addListener(port => {
  const { name } = port;
  const i = name.indexOf(':');
  const cmd = ~i ? name.slice(0, i) : name;
  const arg = ~i ? name.slice(i + 1, 0) : '';
  const fn = onRuntimeConnect[cmd];
  fn?.(arg, port);
});
