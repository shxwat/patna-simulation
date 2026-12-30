// One job in a worker of its own, so that the page can go on. Without a worker the page does the job itself (`instead`): where
// there are none, where it fails, and where its file does not come. A download that stands still reports no error, and the start
// waits for some of these jobs. A worker says 'here' as soon as it runs.
export function beside(url, message, instead, transfer = []) {
  return new Promise((done, failed) => {
    let worker, timer, over = false;
    const end = () => { over = true; clearTimeout(timer); worker?.terminate(); };
    const here = () => { if (over) return; end(); try { done(instead()); } catch (error) { failed(error); } };
    try { worker = new Worker(url, { type: 'module' }); } catch { here(); return; }
    // The second look lets in what came while the page was busy.
    timer = setTimeout(() => { timer = setTimeout(here, 250); }, 5000);
    worker.onmessage = ({ data }) => {
      if (over) return;
      if (data === 'here') clearTimeout(timer);
      else if (data.error) here();
      else { end(); done(data); }
    };
    worker.onerror = (event) => { event.preventDefault?.(); here(); };
    worker.postMessage(message, transfer);
  });
}
