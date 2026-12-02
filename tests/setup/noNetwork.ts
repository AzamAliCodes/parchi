// Specification section 10: a test that performs real network I/O fails.
import net from "node:net";

function refuse(): never {
  throw new Error("Network access is disabled in unit tests.");
}

net.Socket.prototype.connect = refuse;
globalThis.fetch = () => Promise.reject(new Error("Network access is disabled."));
