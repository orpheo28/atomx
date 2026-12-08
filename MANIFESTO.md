# Hardware should ship like software

Designing a circuit board now takes hours, and less every month: engineers and their AI agents draw schematics and route boards faster than ever. Getting that board made still takes weeks.

The weeks are not spent on machines. The machine time on a small batch of boards is hours. The weeks go into everything around it: parts that are out of stock, footprints that do not match the real part, files a factory sends back, quotes that take days, customs that add a surprise, and someone chasing every step.

Passing the design rule check proves the rules, not the board.

We think this is the part worth fixing, so we built AtomX around four commitments.

**1. Check the board the way a factory reads it.** Every line of the bill of materials, every footprint and every power rail is read from your files. Every finding says where it comes from. Nothing is guessed: a part the check cannot prove is a question. Where the value and the footprint allow it, the question carries a proposed specification for you to approve; where they do not, the answer is unknown.

**2. A price you can rely on.** The price comes from the factory's own formula, run by code, and every amount names its source. Shipping and duties are estimates when a source exists, and unknown when none does. Inside a factory's firm frame, the price is guaranteed on the spot; outside it, the factory confirms a firm price within 24 hours. Until a factory accepts its frame in writing, its price is an estimate, and every quote says which it is. The factories connected on a given day are listed at [app.getatomx.com/usines](https://app.getatomx.com/usines).

**3. One order, one party responsible.** The aim is that you order once: code picks the factory that can build the board, the parts are bought only from the manufacturer or its franchised distributors, the build is followed, and AtomX answers for the result. This is not live yet: today an order can be placed only in the sandbox, and nothing is paid or made.

**4. Open where it helps you, careful where it protects you.** The checker, the agent tools and the factory rules are open source, under the MIT licence, free to use and copy. With the local server, your files stay on your machine until you ask for a firm quote. Then they go only to the factories selected for it, with your consent. No factory has signed a confidentiality agreement yet.

Factories are part of this. A factory on AtomX keeps its own price and is to receive ready-to-build files and a paid order. It does not install anything.

AtomX does not design boards. Design with whatever you like. AtomX starts where the board is drawn and ends where it works on your bench.

To check your next board: `claude mcp add --transport http atomx https://mcp.getatomx.com/mcp`, then ask your agent to check it with AtomX.
