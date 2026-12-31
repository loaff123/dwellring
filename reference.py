"""Independent timing oracle for DwellRing. Run python -B reference.py."""
from functools import lru_cache
import json
import random
import subprocess
import sys

SEED = 639207
LETTERS = 'ABCDEFGH'


def instance(slot, dwell, protect, pins, specs):
    return dict(slot=slot, dwell=dwell, protect=protect, pins=pins,
                messages=[dict(name=k, plays=n, seconds=d, weight=w)
                          for k, (n, d, w) in zip(LETTERS, specs)])


def cases():
    # Exact duration, blanked singleton, fully fixed, split ties, long visits.
    yield instance(1, 1, True, '..', [(1, 1, 1)] * 2)
    yield instance(60, 3600, True, '.' * 8, [(1, 60, 20)] * 8)
    yield instance(2, 7, True, 'ABCAB', [(2, 1, 2), (2, 2, 1), (1, 2, 8)])
    yield instance(3, 9, False, '......', [(3, 2, 1), (3, 1, 1)])
    yield instance(4, 11, True, 'A...B....', [(3, 1, 5), (3, 3, 6), (3, 4, 8)])
    yield instance(5, 19, True, 'A.....A...', [(5, 2, 4), (5, 4, 2)])
    rng = random.Random(SEED)
    for i in range(360):
        n = rng.randint(2, 8)
        k = rng.randint(2, min(4, n))
        if i % 7 == 0:
            n, k = 8, 3
        if i % 11 == 0:
            n, k = 9, 2
        slot = rng.randint(1, 12)
        dwell = rng.randint(slot, n*slot)
        if i % 9 == 0:
            dwell = rng.choice([1, slot, n*slot, (n+1)*slot])
        bag = list(LETTERS[:k]) + rng.choices(LETTERS[:k], k=n-k)
        rng.shuffle(bag)
        p = (0, 0, .15, .4, .75)[i % 5]
        pins = ''.join(c if rng.random() < p else '.' for c in bag)
        specs = [(bag.count(c), rng.randint(1, slot), rng.randint(1, 20))
                 for c in LETTERS[:k]]
        yield instance(slot, dwell, bool(i % 2), pins, specs)
    # Dense three-message examples with no singleton to force a zero floor.
    for i in range(36):
        slot = rng.randint(3, 10)
        dwell = rng.randint(2*slot, 6*slot)
        counts = ((3, 3, 3), (2, 3, 4), (4, 2, 2))[i % 3]
        specs = [(n, rng.randint(1, slot), rng.randint(1, 20)) for n in counts]
        pins = '.' * sum(counts) if i % 2 else 'A' + '.' * (sum(counts) - 1)
        yield instance(slot, dwell, True, pins, specs)


def orders(case):
    """Place each quota in order, skipping fixed positions."""
    board = list(case['pins'])
    free = [i for i, k in enumerate(board) if k == '.']
    left = {k: m['plays'] - board.count(k) for k, m in zip(LETTERS, case['messages'])}

    def fill(depth):
        if depth == len(free):
            yield ''.join(board)
            return
        for k in left:
            if left[k]:
                board[free[depth]] = k
                left[k] -= 1
                yield from fill(depth + 1)
                left[k] += 1

    yield from fill(0)


def exhaustive(case):
    n = len(case['pins'])
    period = case['slot'] * n
    opportunity = {}
    for key, m in zip(LETTERS, case['messages']):
        # Every transition falls on an integer second. One midpoint per
        # unit interval gives exact duration, including visits across the seam.
        for j in range(n):
            starts = 2 * j * case['slot']
            mask = 0
            for t in range(period):
                wait = (starts - (2*t + 1)) % (2*period)
                if wait + 2*m['seconds'] <= 2*case['dwell']:
                    mask |= 1 << t
            opportunity[key, j] = mask

    @lru_cache(None)
    def evaluate(key, positions):
        def seen(missing):
            covered = 0
            for j in positions:
                if j != missing:
                    covered |= opportunity[key, j]
            return covered.bit_count()
        nominal = seen(None)
        drops = [dict(slot=j+1, covered=seen(j)) for j in positions]
        guarantee = min(v['covered'] for v in drops) if case['protect'] else nominal
        return nominal, guarantee, drops

    def score(order):
        floor, total, loss = period, 0, 0
        for key, m in zip(LETTERS, case['messages']):
            positions = tuple(i for i, c in enumerate(order) if c == key)
            nominal, worst, _ = evaluate(key, positions)
            floor = min(floor, worst)
            total += m['weight'] * nominal
            loss = max(loss, m['weight'] * (nominal - worst))
        return floor, total, -loss

    scores = {order: score(order) for order in orders(case)}
    best = max(scores.values())
    optimal = {order for order, value in scores.items() if value == best}
    owners = [''.join(sorted({s[i] for s in optimal})) for i in range(n)]
    expected = dict(floor=best[0], total=best[1], loss=-best[2],
                    count=str(len(optimal)), possible=owners)
    def audit_drops(answer):
        for key, row in zip(LETTERS, answer['rows'], strict=False):
            positions = tuple(i for i, c in enumerate(answer['order']) if c == key)
            nominal, worst, drops = evaluate(key, positions)
            if (row['letter'], row['nominal'], row['floor'], row['drops']) != (
                    key, nominal, worst, drops):
                raise AssertionError(('blank audit', key, row, nominal, worst, drops))
        if len(answer['rows']) != len(case['messages']):
            raise AssertionError('Missing message rows')
    return expected, optimal, scores, audit_drops


def verify(actual, expected, optimal):
    for key, value in expected.items():
        if actual[key] != value:
            raise AssertionError((key, actual[key], value))
    if actual['order'] not in optimal:
        raise AssertionError(('witness', actual['order']))


def main():
    inputs = list(cases())
    js = """
        import {solve} from './core.mjs'
        import {readFileSync} from 'node:fs'
        const rows=JSON.parse(readFileSync(0,'utf8')).map(c=>{
            const {floor,total,loss,count,possible,order,rows}=solve(c)
            const n=Number(count)
            if(!Number.isInteger(n) || n<1 || n>40320) throw Error("Bad count")
            const ranks=n<=72 ? Array.from({length:n},(_,i)=>i+1) :
                [1,2,Math.floor(n/4),Math.floor(n/2),Math.floor(3*n/4),n-1,n]
            const witnesses=ranks.map((rank,i)=>{
                const x=solve(c,i%2?rank:String(rank))
                if(x.rank!==String(rank) || x.count!==count) throw Error("Bad rank")
                return x.order
            })
            return {floor,total,loss,count,possible,order,rows,witnesses}
        })
        console.log(JSON.stringify(rows))
    """
    result = subprocess.run(['node', '--input-type=module', '-e', js],
                            input=json.dumps(inputs), text=True, check=True,
                            stdout=subprocess.PIPE, timeout=60)
    outputs = json.loads(result.stdout)
    if len(outputs) != len(inputs):
        raise AssertionError('Wrong response count')
    rows, controls, examples = [], {}, {}
    totals = dict(layouts=0, optima=0, multiple=0, protected=0, positiveProtected=0, lossBreaksTie=0)
    totals.update(ranks=0,fullRankSets=0,blanks=0)
    for i, (case, actual) in enumerate(zip(inputs, outputs)):
        expected, optimal, scores, audit_drops = exhaustive(case)
        try:
            verify(actual, expected, optimal)
            audit_drops(actual)
            ranks = actual['witnesses']
            if ranks[0] != actual['order'] or len(set(ranks)) != len(ranks) or not set(ranks) <= optimal:
                raise AssertionError('Invalid or repeated rank')
            if len(optimal) <= 72 and set(ranks) != optimal:
                raise AssertionError('Missing rank')
            totals['ranks'] += len(ranks)
            totals['fullRankSets'] += len(ranks) == len(optimal)
            totals['blanks'] += len(case['pins'])
        except AssertionError:
            print(json.dumps(dict(i=i, case=case, actual=actual, expected=expected)),
                  file=sys.stderr)
            raise
        rows.append([i, len(scores), actual['order'], *expected.values()])
        totals['layouts'] += len(scores)
        totals['optima'] += len(optimal)
        totals['multiple'] += len(optimal) > 1
        totals['protected'] += case['protect']
        totals['positiveProtected'] += case['protect'] and expected['floor'] > 0
        best = max(scores.values())
        damage = dict(floor=best[0]+1, total=best[1]+1, loss=1-best[2],
                      count=str(len(optimal)+1), possible=[''] + expected['possible'][1:],
                      illegal='Z'*len(case['pins']))
        for order, value in scores.items():
            if order not in optimal:
                damage.setdefault('suboptimal', order)
                if value[:2] == best[:2]:
                    damage['sameFloorAndTotal'] = order
                    totals['lossBreaksTie'] += 1
                    examples.setdefault('thirdObjective', dict(i=i, case=case, rejected=order,
                                                               score=[*value[:2], -value[2]]))
                    break
        for label, mutation in damage.items():
            if label in controls:
                continue
            key = label if label in expected else 'order'
            try:
                verify({**actual, key: mutation}, expected, optimal)
            except AssertionError:
                controls[label] = dict(i=i, field=key, mutation=mutation)
            else:
                raise AssertionError('Undetected mutation ' + label)
    if len(controls) != 8 or len(rows) < 300:
        raise AssertionError((len(rows), controls))
    print(json.dumps(dict(seed=SEED, n=len(rows), totals=totals,
                          rejected=controls, examples=examples,
                          columns=['id', 'layouts', 'witness', *expected], rows=rows),
                     separators=(',', ':')))


if __name__ == '__main__':
    main()
